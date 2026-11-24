// Saves a file the browser already holds (a Blob) to the person's computer, under the given name.
export function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.hidden = true
  document.body.appendChild(link)
  link.click()
  link.remove()
  // Give the download a moment to start before the temporary address is released.
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
