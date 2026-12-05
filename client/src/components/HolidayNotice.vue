<template>
  <div
    v-if="matchedHoliday"
    role="status"
    class="bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold px-4 py-3 rounded-2xl flex items-center gap-2"
  >
    <span class="shrink-0" aria-hidden="true">🇵🇭</span>
    <span>{{ formattedShortDate }} is {{ matchedHoliday.name || matchedHoliday.localName }}. Bookings are closed on this date. Please choose another.</span>
  </div>
</template>

<script>
// Shared by every instance. Only successful responses stay cached.
const holidaysByYear = {};
</script>

<script setup>
import { ref, computed, watch } from 'vue';

const emit = defineEmits(['blocked']);

const props = defineProps({
  date: {
    type: String,
    default: ''
  }
});

const currentYearHolidays = ref([]);
const requestSequence = ref(0);

const parseYear = (dateStr) => {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const match = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  // Date inputs emit partial years (0002, 0020...) while the year is being typed.
  if (!match || Number(match[1]) < new Date().getFullYear()) return null;
  return match[1];
};

const getHolidaysForYear = (year) => {
  if (!holidaysByYear[year]) {
    holidaysByYear[year] = (async () => {
      const response = await fetch(`https://date.nager.at/api/v3/PublicHolidays/${year}/PH`);
      if (!response.ok) throw new Error(`Holiday API returned ${response.status}`);
      const data = await response.json();
      if (!Array.isArray(data)) throw new Error('Unexpected holiday API response');
      return data;
    })().catch(() => {
      // Forget the failure so the next date change retries.
      delete holidaysByYear[year];
      return [];
    });
  }
  return holidaysByYear[year];
};

const matchedHoliday = computed(() => {
  const cleanDate = (props.date || '').trim();
  if (!cleanDate || !Array.isArray(currentYearHolidays.value)) {
    return null;
  }
  return currentYearHolidays.value.find((holiday) => holiday?.date === cleanDate) || null;
});

watch(matchedHoliday, (holiday) => emit('blocked', Boolean(holiday)), { immediate: true });

const formattedShortDate = computed(() => {
  const cleanDate = (props.date || '').trim();
  const match = cleanDate.match(/^\d{4}-(\d{2})-(\d{2})$/);
  if (!match) return cleanDate;

  const monthNames = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
  ];
  const monthIndex = parseInt(match[1], 10) - 1;
  const day = parseInt(match[2], 10);

  if (monthIndex < 0 || monthIndex > 11 || Number.isNaN(day)) {
    return cleanDate;
  }
  return `${monthNames[monthIndex]} ${day}`;
});

watch(
  () => props.date,
  async (newDate) => {
    const seq = ++requestSequence.value;
    const year = parseYear(newDate);

    if (!year) {
      currentYearHolidays.value = [];
      return;
    }

    const holidays = await getHolidaysForYear(year);
    if (seq === requestSequence.value) {
      currentYearHolidays.value = holidays;
    }
  },
  { immediate: true }
);
</script>