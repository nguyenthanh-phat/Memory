export const byId = <E extends HTMLElement>(id: string, type: { new(): E }): E => {
  const node = document.getElementById(id)
  if (!(node instanceof type)) throw new Error(`Missing #${id}`)
  return node
}

export const create = <K extends keyof HTMLElementTagNameMap>(tag: K, parent: Element, className = '', text = ''): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text) node.textContent = text
  parent.append(node)
  return node
}
