const sendSms = async (phone, message) => {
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