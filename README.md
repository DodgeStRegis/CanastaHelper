# Canasta Helper (prototype)

This is a dependency-free prototype you can open directly in a browser.

## Run

- Double-click `index.html`, or
- Drag `index.html` into your browser.

## Controls (current prototype)

- **Setup**: type starting discard cards → press **Enter** (or click **Add to discard**)
- Click **Begin play**, then choose starter by pressing:
  - **↑** partner (top)
  - **↓** me (bottom)
  - **←** opponent (left)
  - **→** opponent (right)
- During play, actions apply to the **current player**:
  - **Pick up (take the pack)**: click it → type the **2 cards used to take** → press **Enter**
  - **Meld**: click it → type cards → press **Enter**
  - **Discard**: click it → type 1 card → press **Enter**

## What works (matches your spec)

- Each player has **In hand**, **Discarded**, **Melded**
- Middle shows the **discard pile grouped by rank** (e.g. `333 44 77777 KK`)
- Start-of-game hands are **13 unknown** cards per player (shown as `?x13`)
- **Pick up / frozen pile rules (helper logic)**:
  - The app shows **Top** and whether the pile is **Frozen**
  - **Frozen** if the pile contains a wild (`2` or `JK`) or a red 3 (`3H` or `3D`)
  - Taking the pack requires typing the 2 cards used:
    - **Frozen**: must be a natural pair matching the top rank (e.g. top `7` → type `77`)
    - **Unfrozen**: either a natural pair (`77`) or natural+wild (`72` or `7JK`)
    - If the **top card** is a wild or a red 3, the app blocks taking the pack
  - When successful: the **top card + the two used cards** are added to that player’s **Melded**; the rest of the pile goes to their **In hand** as known cards
- **Turn draw logic**:
  - If a player’s turn only results in a **discard** (no pack taken), the app assumes they drew **2 cards from stock**, so their **unknown in-hand** count effectively increases by 1
  - If they successfully **take the pack**, they do **not** also draw from stock on that turn
- **Meld** moves typed cards into that player’s **Melded** and removes them from hand *if present*
- **Discard** moves the typed card into that player’s **Discarded** + the middle discard pile and removes it from hand *if present*
- When the discard pile is picked up, those cards are removed from the relevant player’s **Discarded** list (including if they pick up their own discards)

