/**
 * Keeps in a CSS variable the height of a bar that stays at the top, for what has to stay under it on the screen.
 * With a negative `top`, that part of the bar leaves with the page, so it does not count.
 * It is the `ref` of that element. Create it outside the component, so that React does not start again on every render.
 */
export const shareHeight = (variable: `--${string}`) => (element: HTMLElement) => {
  const observer = new ResizeObserver(() => {
    const leaves = Math.min(0, parseFloat(getComputedStyle(element).top) || 0);
    document.documentElement.style.setProperty(variable, `${element.getBoundingClientRect().height + leaves}px`);
  });
  observer.observe(element);
  return () => observer.disconnect();
};
