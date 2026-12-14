// jsdom does not implement layout; the email list calls this to keep the selection in view.
Element.prototype.scrollIntoView = function scrollIntoView() {
  // No layout, nothing to scroll.
};
