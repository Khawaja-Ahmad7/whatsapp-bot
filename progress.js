const fs = require('fs');
const config = require('./config');

/**
 * Loads progress from disk. Returns { sent: string[], failed: string[] }.
 */
function loadProgress() {
    try {
        if (fs.existsSync(config.PROGRESS_FILE)) {
            const raw = fs.readFileSync(config.PROGRESS_FILE, 'utf8');
            const data = JSON.parse(raw);
            return {
                sent: Array.isArray(data.sent) ? data.sent : [],
                failed: Array.isArray(data.failed) ? data.failed : [],
            };
        }
    } catch (err) {
        console.warn('Could not read progress file, starting fresh:', err.message);
    }
    return { sent: [], failed: [] };
}

/**
 * Saves progress to disk (overwrites).
 */
function saveProgress(progress) {
    try {
        fs.writeFileSync(config.PROGRESS_FILE, JSON.stringify(progress, null, 2), 'utf8');
    } catch (err) {
        console.error('Failed to save progress:', err.message);
    }
}

/**
 * Marks a number as successfully sent and persists immediately.
 */
function markSent(progress, number) {
    progress.sent.push(number);
    saveProgress(progress);
}

/**
 * Marks a number as failed and persists immediately.
 */
function markFailed(progress, number) {
    progress.failed.push(number);
    saveProgress(progress);
}

/**
 * Resets the progress file (call after a complete run).
 */
function resetProgress() {
    try {
        if (fs.existsSync(config.PROGRESS_FILE)) {
            fs.unlinkSync(config.PROGRESS_FILE);
        }
    } catch (err) {
        console.error('Failed to reset progress file:', err.message);
    }
}

module.exports = { loadProgress, saveProgress, markSent, markFailed, resetProgress };
