<template>
  <a
    v-if="calendarUrl !== '#'"
    :href="calendarUrl"
    target="_blank"
    rel="noopener noreferrer"
    class="text-xs font-bold text-blue-600 hover:text-blue-700 border border-neutral-200 px-3.5 py-1.5 rounded-full hover:bg-blue-50 transition-all inline-block"
  >
    + Calendar
  </a>
</template>

<script setup>
import { computed } from 'vue';

const props = defineProps({
  booking: {
    type: Object,
    required: true
  }
});

const parseTimeTo24H = (timeStr) => {
  if (!timeStr) return null;
  const match = timeStr.match(/(\d+):(\d+)\s*(AM|PM)/i);
  if (!match) return null;
  let hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2], 10);
  const period = match[3].toUpperCase();
  if (period === 'PM' && hours < 12) hours += 12;
  if (period === 'AM' && hours === 12) hours = 0;
  return { hours, minutes };
};

const toGCalDateTime = (date, time) => {
  const d = date.replace(/-/g, '');
  const h = String(time.hours).padStart(2, '0');
  const m = String(time.minutes).padStart(2, '0');
  return `${d}T${h}${m}00`;
};

const calendarUrl = computed(() => {
  const { booking } = props;
  if (!booking.date || booking.date === '—') return '#';

  const title = `Noir Detailing – ${booking.service}`;
  const details = `Booking ${booking.id}`;
  const location = 'Noir Detailing, Banilad, Cebu City';

  let dates;
  const timeStr = booking.time || '';

  if (timeStr.includes('-')) {
    const parts = timeStr.split('-');
    const start = parseTimeTo24H(parts[0].trim());
    const end = parseTimeTo24H(parts[1].trim());
    if (start && end) {
      dates = `${toGCalDateTime(booking.date, start)}/${toGCalDateTime(booking.date, end)}`;
    }
  }

  if (!dates) {
    const d = booking.date.replace(/-/g, '');
    const nextDay = new Date(booking.date);
    nextDay.setDate(nextDay.getDate() + 1);
    const nd = nextDay.toISOString().split('T')[0].replace(/-/g, '');
    dates = `${d}/${nd}`;
  }

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: title,
    dates,
    ctz: 'Asia/Manila',
    location,
    details
  });

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
});
</script>
