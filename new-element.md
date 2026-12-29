# Design system gaps

## Dropdown cleanup

`nicolabzComponents.initializeDropdown` returns no cleanup function, unlike
`nicolabzTheme.initializeToggle`. Its document click listener remains after the header is
removed, once for each return to the lock screen. It should return a function that removes it.
