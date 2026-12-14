// Desktop links remain visible. A disclosure opens the same links on small screens.
(() => {
  const menu = document.querySelector('.menu');
  const nav = document.querySelector('.nav');
  const setOpen = (open) => {
    menu.setAttribute('aria-expanded', String(open));
    menu.textContent = open ? 'Close' : 'Menu';
  };
  menu.addEventListener('click', () => setOpen(menu.getAttribute('aria-expanded') !== 'true'));
  document.addEventListener('click', (e) => {
    if (!nav.contains(e.target) || e.target.closest('a')) setOpen(false);
  });
  nav.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') {
      setOpen(false);
      menu.focus();
    }
  });
  nav.addEventListener('focusout', (e) => {
    if (!nav.contains(e.relatedTarget)) setOpen(false);
  });
})();
