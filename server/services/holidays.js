/**
 * Philippine public holiday lookup used to block bookings on holidays.
 * Fails open: if the holiday API cannot be reached, bookings are still accepted.
 */

const { dateOnlyKey, TIMEZONE } = require('./scheduling');

const CACHE_MS = 24 * 60 * 60 * 1000;
const cache = new Map();

const getHolidays = async (year) => {
  const cached = cache.get(year);
  if (cached && Date.now() - cached.fetchedAt < CACHE_MS) return cached.holidays;

  try {
    const response = await fetch(`https://date.nager.at/api/v3/PublicHolidays/${year}/PH`, {
      signal: AbortSignal.timeout(5000)
    });
    if (!response.ok) throw new Error(`Holiday API returned ${response.status}`);
    const holidays = await response.json();
    if (!Array.isArray(holidays)) throw new Error('Unexpected holiday API response');
    cache.set(year, { holidays, fetchedAt: Date.now() });
    return holidays;
  } catch (error) {
    console.warn(`Holiday lookup for ${year} failed:`, error.message);
    return cached?.holidays || [];
  }
};

/**
 * Returns an error payload when the date is a holiday, otherwise null.
 * With no date, checks today in the studio's timezone.
 */
const holidayBlock = async (scheduledDate) => {
  const day = scheduledDate
    ? dateOnlyKey(scheduledDate)
    : new Intl.DateTimeFormat('en-CA', { timeZone: TIMEZONE }).format(new Date());
  if (!day) return null;

  const holiday = (await getHolidays(day.slice(0, 4))).find((h) => h.date === day);
  if (!holiday) return null;
  return {
    status: 'error',
    code: 'HOLIDAY_CLOSED',
    holiday_name: holiday.name,
    message: `Bookings are closed on ${day} (${holiday.name}). Please choose another date.`
  };
};

const holidayBlockMessage = async (scheduledDate) => (await holidayBlock(scheduledDate))?.message || null;

module.exports = { holidayBlock, holidayBlockMessage };
