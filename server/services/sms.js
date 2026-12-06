// Philippine numbers to E.164 (09171234567 -> +639171234567).
const toE164 = (raw) => {
  const digits = String(raw || '').replace(/[^\d+]/g, '');
  if (digits.startsWith('+')) return digits;
  if (digits.startsWith('63')) return `+${digits}`;
  if (digits.startsWith('0')) return `+63${digits.slice(1)}`;
  return `+${digits}`;
};

// Used when TWILIO_* variables are set (e.g. a trial account for demos).
const sendViaTwilio = async (phone, message) => {
  const sid = process.env.TWILIO_ACCOUNT_SID.trim();
  const token = (process.env.TWILIO_AUTH_TOKEN || '').trim();
  const from = (process.env.TWILIO_FROM_NUMBER || '').trim();
  try {
    const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`
      },
      body: new URLSearchParams({ To: toE164(phone), From: from, Body: String(message ?? '') })
    });
    if (!response.ok) console.error('[SMS error][twilio]', response.status, await response.text());
    else console.log('[SMS sent][twilio]');
  } catch (error) {
    console.error('[SMS error][twilio]', error);
  }
};

const sendSms = async (phone, message) => {
  if ((process.env.TWILIO_ACCOUNT_SID || '').trim() && String(phone || '').trim()) {
    return sendViaTwilio(phone, message);
  }
  const key = (process.env.SEMAPHORE_API_KEY || '').trim();
  const senderName = (process.env.SEMAPHORE_SENDER_NAME || '').trim();
  const number = String(phone || '').trim();

  if (!key || key.toLowerCase() === 'your-semaphore-api-key' || !number) {
    console.log('[SMS skipped]', phone, message);
    return;
  }

  try {
    const body = new URLSearchParams({
      apikey: key,
      number,
      message: String(message ?? '')
    });

    if (senderName) {
      body.set('sendername', senderName);
    }

    const response = await fetch('https://api.semaphore.co/api/v4/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body
    });

    if (!response.ok) {
      console.error('[SMS error]', response.status, await response.text());
    }
  } catch (error) {
    console.error('[SMS error]', error);
  }
};

module.exports = { sendSms };