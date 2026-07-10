# Requirements Document

## Introduction

The Expense & Budget Visualizer is a mobile-friendly, client-side web application that helps users track daily spending. It provides an input form for logging transactions, a scrollable transaction list with deletion support, a running total balance, and a pie chart visualizing spending by category. All data is persisted in the browser's Local Storage. The application is built with plain HTML, CSS, and Vanilla JavaScript — no frameworks or backend server required.

## Glossary

- **App**: The Expense & Budget Visualizer web application.
- **Transaction**: A single spending record consisting of an Item Name, an Amount, and a Category.
- **Item_Name**: A non-empty text label describing what was purchased.
- **Amount**: A positive numeric value (in the user's local currency unit) representing the cost of a transaction.
- **Category**: A classification for a transaction. Default categories are Food, Transport, and Fun.
- **Transaction_List**: The ordered collection of all Transactions currently stored in Local Storage.
- **Total_Balance**: The sum of all Transaction Amounts in the Transaction_List.
- **Chart**: The pie chart rendered by Chart.js that visualises spending distribution across Categories.
- **Local_Storage**: The browser's Web Storage API used for client-side persistence.
- **Input_Form**: The HTML form through which the user creates new Transactions.
- **Validator**: The client-side logic that checks Input_Form fields before a Transaction is created.
- **Renderer**: The module responsible for updating the DOM whenever the Transaction_List changes.
- **Storage_Manager**: The module responsible for reading from and writing to Local_Storage.

---

## Requirements

### Requirement 1: Transaction Input Form

**User Story:** As a user, I want to fill in an item name, amount, and category and submit the form, so that a new transaction is added to my spending history.

#### Acceptance Criteria

1. THE Input_Form SHALL display three fields: Item_Name (text input, max 100 characters), Amount (numeric input, range 0.01–999,999,999.99), and Category (select input with options Food, Transport, and Fun).
2. WHEN the user submits the Input_Form with all fields populated and Amount in the range 0.01–999,999,999.99, THE Validator SHALL create a new Transaction containing the entered Item_Name, Amount, and Category and add it to the Transaction_List.
3. WHEN the user submits the Input_Form and any field is empty, THE Validator SHALL display an inline error message beneath each empty field and SHALL NOT create a Transaction.
4. WHEN the user submits the Input_Form and the Amount is outside the range 0.01–999,999,999.99 (including zero, negative, or non-numeric values), THE Validator SHALL display an inline error message on the Amount field and SHALL NOT create a Transaction.
5. WHEN a Transaction is successfully created, THE Input_Form SHALL return all fields to their default empty state and remove all displayed error messages within 500ms.
6. WHEN the user types in the Item_Name field and the input reaches 100 characters, THE Input_Form SHALL prevent any further character entry and SHALL display a character-limit indicator.

---

### Requirement 2: Transaction List Display

**User Story:** As a user, I want to see a scrollable list of all my transactions, so that I can review my spending history.

#### Acceptance Criteria

1. THE Renderer SHALL display each Transaction in the Transaction_List showing the Transaction's Item_Name, Amount formatted to 2 decimal places, and Category.
2. WHILE the Transaction_List contains more entries than fit the visible list area, THE Renderer SHALL make the list area independently scrollable without affecting the layout of other page elements.
3. WHEN the Transaction_List contains zero Transactions, THE Renderer SHALL display a placeholder message indicating that no transactions have been recorded, regardless of whether the list container structure is present or the list area is sized for scrolling.
4. WHEN a new Transaction is added to the Transaction_List, THE Renderer SHALL update the displayed list within 1 second without requiring a page reload.
5. IF the Transaction_List fails to load from Local_Storage, THEN THE Renderer SHALL display an error indication to the user and SHALL preserve any in-memory state that was present before the failure.

---

### Requirement 3: Transaction Deletion

**User Story:** As a user, I want to delete a transaction from the list, so that I can remove incorrect or unwanted entries.

#### Acceptance Criteria

1. THE Renderer SHALL display a delete control for each Transaction in the Transaction_List.
2. WHEN the user activates the delete control for a Transaction, THE App SHALL display a confirmation prompt before proceeding with deletion.
3. WHEN the user confirms deletion, THE Storage_Manager SHALL remove that Transaction from the Transaction_List in Local_Storage.
4. WHEN a Transaction is successfully removed from Local_Storage, THE Renderer SHALL update the displayed list, the Total_Balance, and the Chart within 300ms without requiring a page reload.
5. IF the Storage_Manager fails to write the updated Transaction_List to Local_Storage during deletion, THEN THE Storage_Manager SHALL leave the Transaction_List unchanged, THE Renderer SHALL not update the UI, and THE App SHALL display an error message to the user.

---

### Requirement 4: Total Balance Display

**User Story:** As a user, I want to see my total spending balance at the top of the page, so that I always know how much I have spent in total.

#### Acceptance Criteria

1. THE Renderer SHALL display the Total_Balance above all other page content at the top of the App.
2. THE Total_Balance SHALL be calculated as the arithmetic sum of the Amount values of all Transactions in the Transaction_List, rounded to 2 decimal places.
3. WHEN the Transaction_List changes (a Transaction is added or removed), THE Renderer SHALL recalculate and display the updated Total_Balance within 100ms.
4. WHEN the Transaction_List becomes empty (all Transactions removed), THE Renderer SHALL immediately display a Total_Balance of 0.00.

---

### Requirement 5: Spending Chart

**User Story:** As a user, I want to see a pie chart of my spending by category, so that I can understand how my money is distributed across different areas.

#### Acceptance Criteria

1. THE Chart SHALL display a pie chart rendered using Chart.js where each Category present in the Transaction_List is represented as a segment; the angular size of each segment SHALL equal (sum of Amounts for that Category / Total_Balance) × 360°.
2. WHEN the Transaction_List changes (a Transaction is added or removed), THE Renderer SHALL update the Chart to reflect the new per-Category totals within 500ms without requiring a page reload.
3. WHEN the Transaction_List is empty, THE Chart SHALL display a placeholder state showing a visible message that there is no spending data, with no chart segments rendered.
4. THE Chart SHALL assign a distinct colour to each Category such that no two Categories share the same colour; the colour assigned to a Category SHALL remain the same across Chart re-renders within the same session.
5. IF a Transaction has no assigned Category, THEN THE Chart SHALL group that Transaction's Amount under an "Uncategorized" segment.
6. IF Chart.js fails to render, THEN THE App SHALL display a textual fallback showing per-Category totals in the Chart container area.

---

### Requirement 6: Data Persistence

**User Story:** As a user, I want my transactions to be saved between sessions, so that I do not lose my spending history when I close or refresh the browser.

#### Acceptance Criteria

1. WHEN a Transaction is created, THE Storage_Manager SHALL write the updated Transaction_List to Local_Storage within 500ms of the Transaction being added to the in-memory list.
2. WHEN a Transaction is deleted, THE Storage_Manager SHALL write the updated Transaction_List to Local_Storage within 500ms of the Transaction being removed from the in-memory list.
3. WHEN the App loads, THE Storage_Manager SHALL read the Transaction_List from Local_Storage within 1000ms and THE Renderer SHALL display all previously stored Transactions, the correct Total_Balance, and the correct Chart.
4. IF Local_Storage is unavailable or returns data that cannot be parsed as a valid Transaction_List, THEN THE Storage_Manager SHALL initialise the Transaction_List as an empty collection and THE App SHALL remain fully functional, including the ability to create and delete Transactions.
5. IF a Local_Storage write operation fails (e.g., quota exceeded or access denied), THEN THE Storage_Manager SHALL display an error indication to the user and SHALL retain the current in-memory Transaction_List state unchanged.

---

### Requirement 7: Mobile-Friendly Layout

**User Story:** As a user, I want to use the app comfortably on my phone or tablet, so that I can log spending while I am on the go.

#### Acceptance Criteria

1. THE App SHALL use a responsive CSS layout that adapts to any viewport width of 320px or wider without horizontal scrolling or content overflow.
2. THE App SHALL render without overlapping elements, clipped content, or elements overflowing their containers at viewport widths of 375px (iPhone SE), 768px (tablet), and 1280px (desktop) when viewed in Chrome DevTools mobile emulation.
3. ALL interactive elements across the App (including Input_Form fields, submit button, and delete controls) SHALL have a minimum tap target size of 44×44 CSS pixels.

---

### Requirement 8: Browser Compatibility

**User Story:** As a developer, I want the app to work in all modern browsers, so that users are not restricted to a specific browser.

#### Acceptance Criteria

1. THE App SHALL produce identical visual output and functional behavior (transaction creation, deletion, balance update, chart render) in the current stable versions of Chrome, Firefox, Edge, and Safari, with no uncaught JavaScript errors in the browser console.
2. THE App SHALL use only standard Web APIs available in all four target browsers without vendor-specific prefixes.
3. IF a required Web API (e.g., Local_Storage) is not available in the user's browser, THEN THE App SHALL display a message indicating the browser is unsupported and prompt the user to switch to a supported browser.

---

### Requirement 9: Code Structure

**User Story:** As a developer, I want a clean, single-file code structure, so that the project is easy to maintain and extend.

#### Acceptance Criteria

1. THE App SHALL load exactly one CSS file located at `css/style.css`.
2. THE App SHALL load exactly one JavaScript file located at `js/app.js`.
3. THE App SHALL be launchable by opening `index.html` directly in a browser without any build step or local server.
4. IF the CSS file (`css/style.css`) fails to load, THEN THE App SHALL remain functional (all features usable) with degraded styling.
5. THE App SHALL NOT load any external resources that require a network connection at runtime; all external libraries (e.g., Chart.js) SHALL be either bundled locally or loaded from a CDN with a local fallback.

---

### Requirement 10: Performance

**User Story:** As a user, I want the app to load and respond quickly, so that using it never feels slow or frustrating.

#### Acceptance Criteria

1. THE App SHALL complete its initial render — including reading from Local_Storage and drawing the Chart — within 2 seconds when the Transaction_List contains up to 10,000 Transactions, measured on a machine with at least 4 CPU cores and 8 GB RAM.
2. WHEN a Transaction is added or deleted, THE Renderer SHALL update the Transaction_List display, the Total_Balance, and the Chart within 200ms of the operation completing.
3. IF Local_Storage read fails during initial load, THEN THE App SHALL display an error message and render an empty state within 2 seconds, ensuring the App is usable even when persistence is unavailable.
