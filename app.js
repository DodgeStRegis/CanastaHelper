(() => {
  /** @typedef {"left" | "top" | "right" | "bottom"} Seat */
  /** @typedef {"pickup" | "discard" | "meld" | null} Action */
  /** @typedef {"setup" | "chooseStarter" | "play"} Phase */
  /** @typedef {{ rank: string, suit: ("S"|"H"|"D"|"C"|null), by: Seat | null }} PileCard */

  const seatInfo = {
    left: { label: "Opponent (left)" },
    top: { label: "Partner (top)" },
    right: { label: "Opponent (right)" },
    bottom: { label: "Me (bottom)" },
  };

  const turnOrder = /** @type {Seat[]} */ (["bottom", "left", "top", "right"]);

  /** @type {Record<Seat, {unknown: number, known: string[], discarded: string[], melded: string[]}>} */
  const players = {
    left: { unknown: 13, known: [], discarded: [], melded: [] },
    top: { unknown: 13, known: [], discarded: [], melded: [] },
    right: { unknown: 13, known: [], discarded: [], melded: [] },
    bottom: { unknown: 13, known: [], discarded: [], melded: [] },
  };

  /** @type {PileCard[]} */
  let discardPile = [];
  /** @type {Phase} */
  let phase = "setup";
  /** @type {Seat | null} */
  let currentSeat = null;
  /** @type {Action} */
  let currentAction = null;
  /** @type {"none" | "stock" | "pack"} */
  let turnDrawSource = "none";

  const rankOrder = ["3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A", "2", "JK"];
  const rankIndex = new Map(rankOrder.map((r, i) => [r, i]));

  const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));

  const el = {
    status: $("status"),
    discardSummary: $("discard-summary"),
    phaseLabel: $("phase-label"),
    currentPlayer: $("current-player"),
    topCard: $("top-card"),
    pileFrozen: $("pile-frozen"),
    input: /** @type {HTMLInputElement} */ ($("cards-input")),
    btnAddDiscard: /** @type {HTMLButtonElement} */ ($("btn-add-discard")),
    btnBeginPlay: /** @type {HTMLButtonElement} */ ($("btn-begin-play")),
    btnDiscard: /** @type {HTMLButtonElement} */ ($("btn-discard")),
    btnPickup: /** @type {HTMLButtonElement} */ ($("btn-pickup")),
    btnMeld: /** @type {HTMLButtonElement} */ ($("btn-meld")),
    left: {
      hand: $("left-hand"),
      discarded: $("left-discarded"),
      melded: $("left-melded"),
    },
    top: {
      hand: $("top-hand"),
      discarded: $("top-discarded"),
      melded: $("top-melded"),
    },
    right: {
      hand: $("right-hand"),
      discarded: $("right-discarded"),
      melded: $("right-melded"),
    },
    bottom: {
      hand: $("bottom-hand"),
      discarded: $("bottom-discarded"),
      melded: $("bottom-melded"),
    },
  };

  /** @param {string} msg */
  function setStatus(msg, kind = "muted") {
    el.status.textContent = msg;
    el.status.classList.remove("status--ok", "status--danger");
    if (kind === "ok") el.status.classList.add("status--ok");
    if (kind === "danger") el.status.classList.add("status--danger");
  }

  /** @param {Phase} next */
  function setPhase(next) {
    phase = next;

    const inSetup = phase === "setup";
    const inChoose = phase === "chooseStarter";
    const inPlay = phase === "play";

    el.btnAddDiscard.disabled = !inSetup;
    el.btnBeginPlay.disabled = !inSetup;

    el.btnPickup.disabled = !inPlay;
    el.btnMeld.disabled = !inPlay;
    el.btnDiscard.disabled = !inPlay;

    if (inSetup) {
      el.phaseLabel.textContent = "Setup";
      el.currentPlayer.textContent = "";
      currentSeat = null;
      currentAction = null;
      el.input.disabled = false;
      el.input.value = "";
      el.input.placeholder = "starting discard cards, e.g. 777KK or 3H";
      setStatus("Setup: type starting discard cards, then press Enter (or click Add).", "muted");
      el.input.focus();
      return;
    }

    if (inChoose) {
      el.phaseLabel.textContent = "Starter";
      el.currentPlayer.textContent = "";
      currentSeat = null;
      currentAction = null;
      el.input.disabled = false;
      el.input.value = "";
      el.input.placeholder = "press ← ↑ → ↓ to choose starter";
      setStatus("Who starts? Press ← ↑ → ↓.", "muted");
      el.input.focus();
      return;
    }

    if (inPlay) {
      el.phaseLabel.textContent = "Play";
      setAction(null);
      updateCurrentPlayerBadge();
      setStatus("Play: click Pick up / Meld / Discard for the current player.", "muted");
      return;
    }
  }

  function updateCurrentPlayerBadge() {
    if (!currentSeat) {
      el.currentPlayer.textContent = "";
      return;
    }
    const info = seatInfo[currentSeat];
    el.currentPlayer.textContent = info.label;
  }

  /** @param {Seat} seat */
  function setCurrentSeat(seat) {
    currentSeat = seat;
    updateCurrentPlayerBadge();
    turnDrawSource = "none";
  }

  /**
   * Parse cards from input.
   * Supports:
   * - Ranks: 2-9, T/10, J, Q, K, A
   * - Optional suit immediately after rank: S/H/D/C (e.g. 3H, 10S)
   * - Jokers: "JOKER", "JO", "X" (all map to rank "JK")
   * @param {string} raw
   * @returns {Array<{rank: string, suit: ("S"|"H"|"D"|"C"|null)}>}
   */
  function parseCardTokens(raw) {
    const s = (raw || "").toUpperCase().replace(/\s+/g, "");
    /** @type {Array<{rank: string, suit: ("S"|"H"|"D"|"C"|null)}>} */
    const out = [];
    let i = 0;
    while (i < s.length) {
      const ch = s[i];

      // Joker tokens
      if (ch === "X") {
        out.push({ rank: "JK", suit: null });
        i += 1;
        continue;
      }
      if (s.startsWith("JOKER", i)) {
        out.push({ rank: "JK", suit: null });
        i += 5;
        continue;
      }
      if (s.startsWith("JO", i)) {
        out.push({ rank: "JK", suit: null });
        i += 2;
        continue;
      }

      if (ch >= "2" && ch <= "9") {
        const rank = ch;
        const suit = i + 1 < s.length && "SHDC".includes(s[i + 1]) ? /** @type {any} */ (s[i + 1]) : null;
        out.push({ rank, suit });
        i += suit ? 2 : 1;
        continue;
      }
      if (ch === "1" && s[i + 1] === "0") {
        const rank = "10";
        const suit = i + 2 < s.length && "SHDC".includes(s[i + 2]) ? /** @type {any} */ (s[i + 2]) : null;
        out.push({ rank, suit });
        i += suit ? 3 : 2;
        continue;
      }
      if (ch === "T") {
        const rank = "10";
        const suit = i + 1 < s.length && "SHDC".includes(s[i + 1]) ? /** @type {any} */ (s[i + 1]) : null;
        out.push({ rank, suit });
        i += suit ? 2 : 1;
        continue;
      }
      if (ch === "J" || ch === "Q" || ch === "K" || ch === "A") {
        const rank = ch;
        const suit = i + 1 < s.length && "SHDC".includes(s[i + 1]) ? /** @type {any} */ (s[i + 1]) : null;
        out.push({ rank, suit });
        i += suit ? 2 : 1;
        continue;
      }
      // Ignore separators like commas or slashes
      if (ch === "," || ch === "/" || ch === "-") {
        i += 1;
        continue;
      }
      // Unknown char: skip it
      i += 1;
    }
    return out;
  }

  /**
   * @param {string} raw
   * @returns {string[]}
   */
  function parseRanks(raw) {
    return parseCardTokens(raw).map((t) => t.rank);
  }

  /**
   * @param {string[]} cards
   * @returns {string}
   */
  function groupedString(cards) {
    if (!cards.length) return "—";
    /** @type {Map<string, number>} */
    const counts = new Map();
    for (const c of cards) counts.set(c, (counts.get(c) || 0) + 1);

    const ranks = Array.from(counts.keys()).sort((a, b) => {
      const ai = rankIndex.has(a) ? rankIndex.get(a) : 999;
      const bi = rankIndex.has(b) ? rankIndex.get(b) : 999;
      if (ai !== bi) return ai - bi;
      return a.localeCompare(b);
    });

    const groups = ranks.map((r) => {
      const n = counts.get(r) || 0;
      if (n <= 0) return "";
      if (r.length === 1) return r.repeat(n);
      return Array(n).fill(r).join(" ");
    });

    return groups.filter(Boolean).join(" ");
  }

  /**
   * Removes cards from a player's hand *if present*.
   * - Removes from known cards first.
   * - If not found in known, consumes from unknown count if available.
   * @param {Seat} seat
   * @param {string[]} toRemove
   */
  function removeFromHandIfPresent(seat, toRemove) {
    const p = players[seat];
    for (const c of toRemove) {
      const idx = p.known.indexOf(c);
      if (idx !== -1) {
        p.known.splice(idx, 1);
        continue;
      }
      if (p.unknown > 0) {
        p.unknown -= 1;
      }
    }
  }

  /** @param {Action} action */
  function setAction(action) {
    currentAction = action;
    el.btnPickup.classList.toggle("btn--active", action === "pickup");
    el.btnDiscard.classList.toggle("btn--active", action === "discard");
    el.btnMeld.classList.toggle("btn--active", action === "meld");

    const needsInput = phase !== "play" || action !== null;
    el.input.disabled = phase === "play" ? action === null : false;

    if (phase === "play") {
      el.input.placeholder =
        action === "pickup"
          ? "pick up: type 2 cards used (77 or 7+2), press Enter"
          : action === "discard"
            ? "discard: type 1 card, press Enter"
            : action === "meld"
              ? "meld: type cards, press Enter"
              : "—";

      if (action) {
        el.input.focus();
        el.input.select();
      }
    }
  }

  function handString(seat) {
    const p = players[seat];
    const unknownPart = p.unknown > 0 ? `?x${p.unknown}` : "";
    const knownPart = p.known.length ? groupedString(p.known) : "";
    if (unknownPart && knownPart) return `${unknownPart} + ${knownPart}`;
    if (unknownPart) return unknownPart;
    if (knownPart) return knownPart;
    return "—";
  }

  function addToDiscardFromInput() {
    const cards = parseCardTokens(el.input.value);
    if (cards.length === 0) {
      setStatus("Type some cards to add to the discard pile.", "danger");
      return;
    }
    discardPile.push(...cards.map((c) => ({ rank: c.rank, suit: c.suit, by: null })));
    el.input.value = "";
    setStatus(`Added ${cards.map((c) => c.rank).join("")} to the discard pile.`, "ok");
    render();
  }

  /** @param {Seat} seat */
  function chooseStarter(seat) {
    setCurrentSeat(seat);
    setPhase("play");
    turnDrawSource = "none";
    setStatus(`Starter set: ${seatInfo[seat].label}.`, "ok");
    render();
  }

  function isWildRank(rank) {
    return rank === "2" || rank === "JK";
  }

  /** @param {PileCard} c */
  function isRedThree(c) {
    return c.rank === "3" && (c.suit === "H" || c.suit === "D");
  }

  /** @param {PileCard[]} pile */
  function isPileFrozen(pile) {
    return pile.some((c) => isWildRank(c.rank) || isRedThree(c));
  }

  /** @param {PileCard} c */
  function cardLabel(c) {
    if (c.rank === "JK") return "JK";
    if (c.suit) return `${c.rank}${c.suit}`;
    return c.rank;
  }

  function takePackForCurrentPlayerFromInput() {
    if (!currentSeat) {
      setStatus("No current player set.", "danger");
      return;
    }
    if (discardPile.length === 0) {
      setStatus("Discard pile is empty.", "danger");
      return;
    }
    const top = discardPile[discardPile.length - 1];
    const frozen = isPileFrozen(discardPile);

    if (turnDrawSource === "stock") {
      setStatus("Already drew from stock this turn; can't take the pack now.", "danger");
      return;
    }

    if (isWildRank(top.rank)) {
      setStatus(`Can't take the pack: top card is a wild (${cardLabel(top)}).`, "danger");
      return;
    }
    if (isRedThree(top)) {
      setStatus(`Can't take the pack: top card is a red 3 (${cardLabel(top)}).`, "danger");
      return;
    }

    const used = parseRanks(el.input.value);
    if (used.length !== 2) {
      setStatus("Pick up requires typing exactly 2 cards used to take the pack.", "danger");
      return;
    }

    const topRank = top.rank;
    const usedWildCount = used.filter((r) => isWildRank(r)).length;
    const usedTopCount = used.filter((r) => r === topRank).length;

    if (frozen) {
      if (usedWildCount > 0 || usedTopCount !== 2) {
        setStatus(`Pile Frozen: need 2 natural ${topRank} to take the pack.`, "danger");
        return;
      }
    } else {
      const okPair = usedTopCount === 2 && usedWildCount === 0;
      const okNatPlusWild = usedTopCount === 1 && usedWildCount === 1;
      if (!okPair && !okNatPlusWild) {
        setStatus(
          `Pile Unfrozen: need ${topRank}${topRank} OR ${topRank}+wild (2/JK) to take the pack.`,
          "danger",
        );
        return;
      }
    }

    // Remove the cards used to take the pack from hand (if present).
    removeFromHandIfPresent(currentSeat, used);

    // Remove any discards that are leaving the pile from the relevant player's discarded list.
    for (const c of discardPile) {
      if (!c.by) continue;
      const arr = players[c.by].discarded;
      const idx = arr.indexOf(c.rank);
      if (idx !== -1) arr.splice(idx, 1);
    }

    // Everything except the top card goes into hand (known).
    const rest = discardPile.slice(0, -1);
    players[currentSeat].known.push(...rest.map((c) => c.rank));

    // The top card + the two used cards form the pickup meld.
    players[currentSeat].melded.push(topRank, ...used);

    discardPile = [];
    el.input.value = "";
    setAction(null);
    turnDrawSource = "pack";
    setStatus(
      `Took the pack (${frozen ? "Frozen" : "Unfrozen"}). Melded ${topRank}+${used.join("")}.`,
      "ok",
    );
    render();
  }

  function meldForCurrentPlayerFromInput() {
    if (!currentSeat) {
      setStatus("No current player set.", "danger");
      return;
    }
    const cards = parseRanks(el.input.value);
    if (cards.length === 0) {
      setStatus("Type melded cards first.", "danger");
      return;
    }
    players[currentSeat].melded.push(...cards);
    removeFromHandIfPresent(currentSeat, cards);
    el.input.value = "";
    setStatus(`Melded ${cards.join("")} for ${seatInfo[currentSeat].label}.`, "ok");
    render();
  }

  function discardForCurrentPlayerFromInput() {
    if (!currentSeat) {
      setStatus("No current player set.", "danger");
      return;
    }
    const cards = parseRanks(el.input.value);
    if (cards.length !== 1) {
      setStatus("Discard needs exactly 1 card.", "danger");
      return;
    }
    const card = cards[0];

    // If the player hasn't taken from stock or pack yet this turn,
    // assume they drew 2 unknown cards from the stock.
    if (turnDrawSource === "none") {
      players[currentSeat].unknown += 2;
      turnDrawSource = "stock";
    }
    players[currentSeat].discarded.push(card);
    discardPile.push({ rank: card, suit: null, by: currentSeat });
    removeFromHandIfPresent(currentSeat, [card]);
    el.input.value = "";

    // Advance turn after a discard.
    const idx = turnOrder.indexOf(currentSeat);
    const nextSeat = turnOrder[(idx + 1) % turnOrder.length];
    setCurrentSeat(nextSeat);

    setStatus(`Discarded ${card}. Next: ${seatInfo[nextSeat].label}.`, "ok");
    render();
  }

  function discardRanks() {
    return discardPile.map((c) => c.rank);
  }

  function render() {
    el.discardSummary.textContent = groupedString(discardRanks());
    const top = discardPile.length ? discardPile[discardPile.length - 1] : null;
    el.topCard.textContent = top ? `Top: ${cardLabel(top)}` : "Top: —";
    el.pileFrozen.textContent = discardPile.length
      ? isPileFrozen(discardPile)
        ? "Frozen"
        : "Unfrozen"
      : "—";

    for (const seat of /** @type {Seat[]} */ (["left", "top", "right", "bottom"])) {
      el[seat].hand.textContent = handString(seat);
      el[seat].discarded.textContent = groupedString(players[seat].discarded);
      el[seat].melded.textContent = groupedString(players[seat].melded);
    }
    updateCurrentPlayerBadge();
  }

  function seatForArrowKey(key) {
    if (key === "ArrowLeft") return "left";
    if (key === "ArrowUp") return "top";
    if (key === "ArrowRight") return "right";
    if (key === "ArrowDown") return "bottom";
    return null;
  }

  function wire() {
    el.btnAddDiscard.addEventListener("click", () => {
      if (phase !== "setup") return;
      addToDiscardFromInput();
    });

    el.btnBeginPlay.addEventListener("click", () => {
      if (phase !== "setup") return;
      setPhase("chooseStarter");
      render();
    });

    el.btnPickup.addEventListener("click", () => {
      if (phase !== "play") return;
      setAction("pickup");
    });

    el.btnMeld.addEventListener("click", () => {
      if (phase !== "play") return;
      setAction("meld");
    });

    el.btnDiscard.addEventListener("click", () => {
      if (phase !== "play") return;
      setAction("discard");
    });

    window.addEventListener("keydown", (e) => {
      // Handle P, M, D shortcuts for Pickup, Meld, Discard
      if (phase === "play") {
        if (e.key.toLowerCase() === "p") {
          e.preventDefault();
          setAction("pickup");
          return;
        }
        if (e.key.toLowerCase() === "m") {
          e.preventDefault();
          setAction("meld");
          return;
        }
        if (e.key.toLowerCase() === "d") {
          e.preventDefault();
          setAction("discard");
          return;
        }
      }

      if (e.key !== "Enter") return;

      if (phase === "setup") {
        e.preventDefault();
        addToDiscardFromInput();
        return;
      }

      if (phase === "play") {
        if (currentAction === "pickup") {
          e.preventDefault();
          takePackForCurrentPlayerFromInput();
          return;
        }
        if (currentAction === "meld") {
          e.preventDefault();
          meldForCurrentPlayerFromInput();
          return;
        }
        if (currentAction === "discard") {
          e.preventDefault();
          discardForCurrentPlayerFromInput();
          return;
        }
      }
    });

    window.addEventListener("keydown", (e) => {
      const seat = seatForArrowKey(e.key);
      if (!seat) return;

      if (phase === "chooseStarter") {
        e.preventDefault();
        chooseStarter(seat);
        return;
      }

      if (phase === "play") {
        const inputFocused = document.activeElement === el.input;
        const hasText = (el.input.value || "").length > 0;
        if (inputFocused && hasText) return;
        e.preventDefault();
        setCurrentSeat(seat);
        setStatus(`Current player: ${seatInfo[seat].label}.`, "ok");
        render();
      }
    });
  }

  wire();
  setPhase("setup");
  render();
})();
