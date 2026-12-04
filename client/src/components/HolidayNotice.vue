<template>
  <div
    v-if="matchedHoliday"
    role="status"
    class="bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold px-4 py-3 rounded-2xl flex items-center gap-2"
  >
    <span class="shrink-0" aria-hidden="true">🇵🇭</span>
    <span>{{ formattedShortDate }} is {{ matchedHoliday.name || matchedHoliday.localName }}. Expect longer waiting times.</span>
  </div>
</template>

<script setup>
import { ref, computed, watch } from 'vue';

const props = defineProps({
  date: {
    type: String,
    default: ''
  }
});

const holidaysByYear = {};

const currentYearHolidays = ref([]);
const requestSequence = ref(0);

const parseYear = (dateStr) => {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const match = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return match ? match[1] : null;
};

const getHolidaysForYear = async (year) => {
  if (Object.prototype.hasOwnProperty.call(holidaysByYear, year)) {
    return holidaysByYear[year];
  }

  const requestPromise = (async () => {
    try {
      const response = await fetch(`https://date.nager.at/api/v3/PublicHolidays/${year}/PH`);
      if (!response.ok) {
        return [];
      }
      const data = await response.json();
      return Array.isArray(data) ? data : [];
    } catch {
      return [];
    }
  })();

  holidaysByYear[year] = requestPromise;
  const resolved = await requestPromise;
  holidaysByYear[year] = resolved;
  return resolved;
};

const matchedHoliday = computed(() => {
  const cleanDate = (props.date || '').trim();
  if (!cleanDate || !Array.isArray(currentYearHolidays.value)) {
    return null;
  }
  return currentYearHolidays.value.find((holiday) => holiday?.date === cleanDate) || null;
});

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