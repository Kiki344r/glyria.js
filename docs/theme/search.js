// Search box of the sidebar. The site works without it: the box stays hidden.
const form = document.querySelector(".search")
const input = form.querySelector("input")
const results = document.querySelector(".results")
const tree = document.querySelector(".tree")
const limit = 50

const rank = (label, query) => {
  const name = label.toLowerCase()
  const member = name.slice(name.lastIndexOf(".") + 1)
  if (name === query) return 0
  if (member === query) return 1
  if (name.startsWith(query)) return 2
  if (member.startsWith(query)) return 3
  return name.includes(query) ? 4 : Infinity
}

const search = () => {
  const query = input.value.trim().toLowerCase()
  tree.hidden = query !== ""
  results.hidden = query === ""
  if (!query) return

  const found = window.searchIndex
    .map(([label, path, kind]) => ({ label, path, kind, score: rank(label, query) }))
    .filter(({ score }) => score < Infinity)
    .sort((a, b) => a.score - b.score || a.label.length - b.label.length)
    .slice(0, limit)

  results.replaceChildren(
    ...found.map(({ label, path, kind }) => {
      const item = document.createElement("li")
      const link = document.createElement("a")
      const type = document.createElement("span")
      link.href = form.dataset.root + path
      link.textContent = label
      type.textContent = kind
      link.append(type)
      item.append(link)
      return item
    }),
  )
  if (!found.length) results.textContent = form.dataset.empty
}

form.hidden = false
input.addEventListener("input", search)
form.addEventListener("submit", (event) => {
  event.preventDefault()
  results.querySelector("a")?.click()
})
document.addEventListener("keydown", (event) => {
  const typing = event.target.closest("input, textarea")
  if (event.key === "/" && !typing) {
    event.preventDefault()
    input.focus()
  }
  if (event.key === "Escape" && typing) {
    input.value = ""
    search()
  }
})

// Long lists: keep the current page in view after navigating.
const current = tree.querySelector("[aria-current]")
const sidebar = document.querySelector(".sidebar")
if (current) sidebar.scrollTop = current.offsetTop - sidebar.clientHeight / 3
search()
