// Run before styles load so a saved preference survives page changes without flashing.
(() => {
  const media = matchMedia('(prefers-color-scheme: dark)');
  const root = document.documentElement;
  let preference = 'system';
  try {
    preference = localStorage.getItem('vibesys-appearance') || preference;
  } catch {}
  const apply = () => {
    root.dataset.mode =
      preference === 'light' || preference === 'dark' ? preference : media.matches ? 'dark' : 'light';
  };
  apply();
  media.addEventListener('change', apply);
  document.addEventListener('DOMContentLoaded', () => {
    const picker = document.querySelector('#appearance');
    if (!picker) return;
    picker.value = preference;
    picker.addEventListener('change', () => {
      preference = picker.value;
      apply();
      try {
        localStorage.setItem('vibesys-appearance', preference);
      } catch {}
    });
  });
})();
