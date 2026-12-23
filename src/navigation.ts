import { byId, create } from './dom'
import { phase } from './motion'
import { stations, title } from './story'
import { FIRST_MEMORY, STOP_COUNT, SWARM } from './timeline'

export function createNavigation(go: (stop: number) => void) {
  const heading = byId('title', HTMLHeadingElement), nav = document.querySelector('nav')
  if (!nav) throw new Error('Missing navigation')
  heading.textContent = title
  // Labels are for screen readers only; nothing is printed on the page.
  const names = [title, 'Cận cảnh', 'Mở trứng', ...stations.map(station => station.name), 'Tất cả ảnh', 'Khép trứng']
  const dots = names.map((name, stop) => {
    const dot = create('button', nav); dot.type = 'button'; dot.ariaLabel = name; dot.onclick = () => go(stop)
    if (stations[stop - FIRST_MEMORY]?.startsGroup || stop === SWARM) dot.classList.add('gap')
    return dot
  })
  let current = -1, shown = -1
  return {
    update(s: number): number {
      const opacity = 1 - phase(s, .04, .5)
      if (opacity !== shown) {
        shown = opacity
        heading.style.opacity = opacity.toFixed(3); heading.style.visibility = opacity > .005 ? 'visible' : 'hidden'
      }
      const index = Math.max(0, Math.min(STOP_COUNT - 1, Math.round(s)))
      if (index !== current) {
        current = index
        dots.forEach((dot, stop) => {
          dot.classList.toggle('current', stop === index)
          if (stop === index) dot.setAttribute('aria-current', 'step')
          else dot.removeAttribute('aria-current')
        })
      }
      return current
    },
  }
}
