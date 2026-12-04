export default defineBackground(() => {
  // The toolbar button opens the side panel from a click handler rather than with `openPanelOnActionClick`: a click
  // that reaches the extension also lets it read the tab the user is on (`activeTab`), without asking for the site.
  void browser.sidePanel.setPanelBehavior({ openPanelOnActionClick: false })
  browser.action.onClicked.addListener((tab) => {
    void browser.sidePanel.open({ windowId: tab.windowId })
  })
})
