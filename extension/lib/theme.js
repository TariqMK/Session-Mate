// Applies the chosen theme before the page is drawn, so a dark page never flashes white.
// localStorage is used because it can be read instantly. It only holds the theme name.
document.documentElement.dataset.theme = localStorage.getItem("theme") ?? "system";
