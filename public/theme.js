// Aplica el tema guardado antes de pintar (evita parpadeo).
// Va en un archivo aparte porque la política de seguridad (_headers) no permite código dentro del HTML.
try {
  var t = localStorage.getItem('sicha-theme');
  if (t !== 'light' && t !== 'dark') t = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  document.documentElement.dataset.theme = t;
} catch (e) {}
