export default defineBackground(() => {
  // Clicking the toolbar button opens the side panel.
  void browser.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })
})
