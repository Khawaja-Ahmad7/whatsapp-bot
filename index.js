const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion } = require('@whiskeysockets/baileys');
const qrcodeTerminal = require('qrcode-terminal');
const QRCode = require('qrcode');
const { exec } = require('child_process');
const xlsx = require('xlsx');
const fs = require('fs');
const path = require('path');
const config = require('./config');
const { loadProgress, markSent, markFailed } = require('./progress');

// ─── Helpers ────────────────────────────────────────────────
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function randomBetween(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
}

// ─── Read & clean phone numbers from Excel ──────────────────
function getNumbersFromExcel(filePath) {
    try {
        const workbook = xlsx.readFile(filePath);
        const sheet = workbook.Sheets[workbook.SheetNames[0]];
        const data = xlsx.utils.sheet_to_json(sheet);

        const seen = new Set();
        const numbers = [];
        let skipped = 0;

        for (const row of data) {
            const numField = row.number || row.Phone || row.phone || row.Number || row.Contacts || row.contacts;
            if (!numField) {
                skipped++;
                continue;
            }

            let clean = String(numField).replace(/\D/g, '');

            // Pakistani local format 03xx → 923xx
            if (clean.startsWith('0') && clean.length === 11) {
                clean = '92' + clean.substring(1);
            }

            if (clean.length < 10 || clean.length > 15) {
                console.log(`  Skipping invalid number: ${numField}`);
                skipped++;
                continue;
            }

            if (seen.has(clean)) {
                console.log(`  Skipping duplicate: ${clean}`);
                continue;
            }

            seen.add(clean);
            numbers.push(clean);
        }

        if (skipped > 0) {
            console.log(`Skipped ${skipped} rows (missing or invalid numbers).`);
        }

        return numbers;
    } catch (error) {
        console.error('Failed to read the Excel file:', error.message);
        return [];
    }
}

// ─── Main send logic ────────────────────────────────────────
async function sendBulkMessages(sock) {
    // 1. Read numbers
    const allNumbers = getNumbersFromExcel(config.CONTACTS_FILE);
    if (allNumbers.length === 0) {
        console.log("No numbers found. Check your Excel file (header should be 'number', 'Phone', or 'Number').");
        return;
    }

    // 2. Load progress & filter out already-sent numbers
    const progress = loadProgress();
    const sentSet = new Set(progress.sent);
    const numbers = allNumbers.filter((n) => !sentSet.has(n));

    console.log(`Found ${allNumbers.length} total, ${allNumbers.length - numbers.length} already sent, ${numbers.length} remaining.`);

    if (numbers.length === 0) {
        console.log('All numbers already sent! Delete progress.json to start fresh.');
        return;
    }

    // 3. Validate media file
    if (!fs.existsSync(config.MEDIA_PATH)) {
        console.error(`Media file not found: ${config.MEDIA_PATH}`);
        console.error('Place your image in the "media" folder inside the project.');
        return;
    }

    const imageBuffer = fs.readFileSync(config.MEDIA_PATH);

    // 4. Send loop
    let sentInRun = 0;

    for (let i = 0; i < numbers.length; i++) {
        const number = numbers[i];
        const jid = `${number}@s.whatsapp.net`;

        try {
            // Single message: image + caption
            await sock.sendMessage(jid, {
                image: imageBuffer,
                caption: config.MESSAGE_TEXT,
            });

            markSent(progress, number);
            sentInRun++;
            console.log(`[${sentInRun}/${numbers.length}] ✓ Sent to ${number}`);
        } catch (error) {
            markFailed(progress, number);
            console.error(`[${sentInRun + 1}/${numbers.length}] ✗ Failed ${number}: ${error.message}`);
            continue;
        }

        // Delay logic (skip after last message)
        if (i < numbers.length - 1) {
            if (sentInRun % config.BATCH_SIZE === 0) {
                const breakMs = randomBetween(config.MIN_BREAK_MINS * 60000, config.MAX_BREAK_MINS * 60000);
                console.log(`\n⏸  Batch break: ${(breakMs / 60000).toFixed(1)} min after ${sentInRun} messages...\n`);
                await delay(breakMs);
            } else {
                const waitMs = randomBetween(config.MIN_DELAY_SECS * 1000, config.MAX_DELAY_SECS * 1000);
                console.log(`   Waiting ${(waitMs / 1000).toFixed(0)}s...`);
                await delay(waitMs);
            }
        }
    }

    console.log(`\nFinished! Sent ${sentInRun} messages.`);

    if (progress.failed.length > 0) {
        console.log(`⚠  ${progress.failed.length} failed numbers saved in progress.json — review and retry.`);
    }
}

// ─── Connect & Start ────────────────────────────────────────
async function startBot() {
    const { state, saveCreds } = await useMultiFileAuthState(config.AUTH_FOLDER);
    const { version } = await fetchLatestBaileysVersion();

    console.log(`Using Baileys v${version.join('.')}`);

    const sock = makeWASocket({
        version,
        auth: state,
        browser: ['Chrome', 'Desktop', '10.0'],
    });

    // Save credentials whenever they update
    sock.ev.on('creds.update', saveCreds);

    // Handle connection events
    sock.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect, qr } = update;

        if (qr) {
            // Render the QR code in the terminal ourselves
            qrcodeTerminal.generate(qr, { small: true });
            console.log('\n📱 Scan the QR code above with WhatsApp:');
            console.log('   WhatsApp → Settings → Linked Devices → Link a Device\n');
        }

        if (connection === 'open') {
            console.log('\n✅ Connected to WhatsApp!\n');
            await sendBulkMessages(sock);
            console.log('\n✅ All done! You can press Ctrl+C to exit.');
        }

        if (connection === 'close') {
            const statusCode = lastDisconnect?.error?.output?.statusCode;
            const shouldReconnect = statusCode !== DisconnectReason.loggedOut;

            if (shouldReconnect) {
                console.log(`\n⚠  Disconnected (code ${statusCode}). Reconnecting in 5s...`);
                await delay(5000);
                startBot();
            } else {
                console.log('Logged out. Delete the "auth_info" folder and restart.');
            }
        }
    });
}

// ─── Graceful shutdown ──────────────────────────────────────
process.on('SIGINT', () => {
    console.log('\nShutting down... Progress has been saved.');
    process.exit(0);
});

// ─── Start ──────────────────────────────────────────────────
startBot().catch((err) => {
    console.error('Failed to start:', err);
});
