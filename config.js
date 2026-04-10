const path = require('path');

module.exports = {
    // Path to the Excel file with phone numbers
    CONTACTS_FILE: path.join(__dirname, 'contacts.xlsx'),

    // Path to the image to send
    MEDIA_PATH: path.join(__dirname, 'media', 'eid_message_dr_yasir.png'),

    // The message to send as a caption with the image
    MESSAGE_TEXT:
        "Eid-ul-Fitr Mubarak \nMay this Eid give you all the reasons to make your life even more beautiful.\n*From Dr. Yasir and Al-Fazal team*",

    // Progress file to track sent numbers (enables resume on crash)
    PROGRESS_FILE: path.join(__dirname, 'progress.json'),

    // Auth session folder
    AUTH_FOLDER: path.join(__dirname, 'auth_info'),

    // Delay between individual messages (seconds)
    MIN_DELAY_SECS: 15,
    MAX_DELAY_SECS: 30,

    // Long break after every BATCH_SIZE messages (minutes)
    BATCH_SIZE: 50,
    MIN_BREAK_MINS: 15,
    MAX_BREAK_MINS: 25,
};
