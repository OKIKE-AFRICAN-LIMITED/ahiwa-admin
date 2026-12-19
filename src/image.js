// Pictures for billboards: cropped to the board's shape (2 wide by 1 high).
async function loadBitmap(file) {
  if ('createImageBitmap' in window) {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' })
    } catch {
      // fall through to the <img> route (older Safari)
    }
  }
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    return img
  } catch {
    throw new Error('That photo could not be opened. Try a JPG or PNG.')
  } finally {
    URL.revokeObjectURL(url)
  }
}

// A picture for a billboard: cropped from the middle to the board's shape
// (2 wide by 1 high) and sized for a big board, as a JPEG file.
export async function billboardPhoto(file, width = 1280) {
  if (!file || !file.type.startsWith('image/')) throw new Error('Please pick a picture.')
  const bitmap = await loadBitmap(file)
  const height = Math.round(width / 2)
  const target = 2
  let sw = bitmap.width
  let sh = bitmap.height
  if (sw / sh > target) sw = sh * target
  else sh = sw / target
  const sx = (bitmap.width - sw) / 2
  const sy = (bitmap.height - sh) / 2
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, width, height)
  ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, width, height)
  bitmap.close?.()
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.8))
  if (!blob) throw new Error('That picture could not be prepared. Try a JPG or PNG.')
  return blob
}
