import { asset } from './assets'
import { create } from './dom'
import { library, mediaUrl } from './story'

const icon = (path: string): string => `<svg viewBox="0 0 24 24"><path d="${path}"/></svg>`

export function createLightbox(onSound: (videoPlaying: boolean) => void) {
  const dialog = create('dialog', document.body); dialog.ariaLabel = 'Xem ảnh'
  const media = create('div', dialog); media.id = 'media'
  let selected = 0, dragged = false
  let drag: { x: number; y: number; left: number; top: number } | null = null

  const clear = (): void => {
    const movie = media.querySelector('video')
    if (movie) { movie.pause(); movie.removeAttribute('src'); movie.load() }
    media.replaceChildren(); media.classList.remove('zoomed'); onSound(false)
  }
  const toggleZoom = (image: HTMLImageElement, x: number, y: number): void => {
    const box = image.getBoundingClientRect()
    if (media.classList.toggle('zoomed')) {
      const scale = Math.max(1.6, Math.min(2.6, image.naturalWidth / box.width))
      image.style.width = `${box.width * scale}px`; image.style.height = `${box.height * scale}px`
      media.scrollTo(media.scrollWidth * x - media.clientWidth / 2, media.scrollHeight * y - media.clientHeight / 2)
    } else image.style.width = image.style.height = ''
  }
  const show = (index: number): void => {
    clear(); selected = (index + library.length) % library.length
    const { id, caption } = library[selected]
    if (!dialog.open) dialog.showModal()
    if (id === 'night') {
      const movie = create('video', media)
      Object.assign(movie, { controls: true, playsInline: true, poster: mediaUrl('night', 'small'), src: asset('memories/night.mp4') })
      movie.onplay = () => onSound(true)
      movie.onpause = () => { if (movie.isConnected) onSound(false) }
      movie.play().catch(() => { /* the visible controls remain available */ })
      return
    }
    const image = create('img', media)
    image.alt = caption || `Ảnh ${id}`; image.draggable = false; image.decoding = 'async'; image.src = mediaUrl(id)
    // The size already in the cache shows at once while the large one arrives.
    if (!image.complete) image.style.background = `center/contain no-repeat url(${mediaUrl(id, 'tiny')})`
    image.onclick = event => {
      if (dragged) return
      const box = image.getBoundingClientRect()
      toggleZoom(image, (event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height)
    }
  }
  for (const [id, name, path, action] of [
    ['previous', 'Ảnh trước', 'm14.5 5-7 7 7 7', () => show(selected - 1)],
    ['following', 'Ảnh tiếp theo', 'm9.5 5 7 7-7 7', () => show(selected + 1)],
    ['dismiss', 'Đóng', 'm6 6 12 12M18 6 6 18', () => dialog.close()],
  ] as const) {
    const button = create('button', dialog); button.id = id; button.type = 'button'; button.ariaLabel = name
    button.innerHTML = icon(path); button.onclick = action
  }
  dialog.onclose = clear
  dialog.onkeydown = event => {
    if (event.target instanceof HTMLVideoElement) return
    if (event.key === 'ArrowRight') show(selected + 1)
    if (event.key === 'ArrowLeft') show(selected - 1)
  }
  media.onclick = event => { if (event.target === media) dialog.close() }
  media.onpointerdown = event => {
    dragged = false
    if (event.pointerType !== 'mouse' || !media.classList.contains('zoomed')) return
    drag = { x: event.clientX, y: event.clientY, left: media.scrollLeft, top: media.scrollTop }
  }
  media.onpointermove = event => {
    if (!drag) return
    if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) > 4) dragged = true
    if (dragged) media.scrollTo(drag.left + drag.x - event.clientX, drag.top + drag.y - event.clientY)
  }
  media.onpointerup = media.onpointerleave = () => { drag = null }
  let touchX = 0
  media.addEventListener('touchstart', event => { touchX = event.touches[0].clientX }, { passive: true })
  media.addEventListener('touchend', event => {
    const travel = event.changedTouches[0].clientX - touchX
    if (!media.classList.contains('zoomed') && !(event.target instanceof HTMLVideoElement) && Math.abs(travel) > 55) show(selected - Math.sign(travel))
  })
  return { show, get open() { return dialog.open } }
}
