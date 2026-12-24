/**
 * Keeps the real height of an element in a CSS variable, for what has to stay under it on the screen.
 * It is the `ref` of that element. Create it outside the component, so that React does not start again on every render.
 */
export const shareHeight = (variable: `--${string}`) => (element: HTMLElement) => {
  const observer = new ResizeObserver(() => {
    document.documentElement.style.setProperty(variable, `${element.getBoundingClientRect().height}px`);
  });
  observer.observe(element);
  return () => observer.disconnect();
};
