// Runs before first paint so the page never flashes the wrong theme.
(function () {
  var theme;
  try { theme = localStorage.getItem('landlock-theme'); } catch (e) {}
  if (theme !== 'day' && theme !== 'night') {
    theme = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'night' : 'day';
  }
  document.documentElement.setAttribute('data-theme', theme);
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme === 'night' ? '#070D14' : '#F5F7F6');
})();
