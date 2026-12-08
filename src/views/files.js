/**
 * Save a small text file (the settings profile) through the browser's normal
 * download. Only settings are ever passed here, never pupil data (rule P5).
 */
export function saveTextFile(fileName, text, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.rel = 'noopener';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
