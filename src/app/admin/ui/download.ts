/** Leaves a file that the page has just made in the downloads of who asked for it. */
export function download(name: string, content: BlobPart, type = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') {
  const address = URL.createObjectURL(new Blob([content], { type }));
  Object.assign(document.createElement('a'), { href: address, download: name }).click();
  // The browser reads it after the click.
  setTimeout(() => URL.revokeObjectURL(address), 60_000);
}
