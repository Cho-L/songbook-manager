// Router destinations can mount after the browser has tried to follow the fragment.
export function scrollToSection(section: HTMLElement | null) {
  if (section && window.location.hash === "#" + section.id) {
    section.scrollIntoView({ block: "center" });
  }
}
