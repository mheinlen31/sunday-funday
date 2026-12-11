"""Every 2026 trade, graded -- the one hand-authored list both refresh scripts
read. refresh_data.py (workbook, offseason) applies the roster moves and the
purse changes from it; refresh_cloud.py (the Action, stdlib) republishes the
list and the next-year budget rows into js/data.js on every run, lock or no
lock, so an in-season trade reaches the Trades page without the workbook.

Each side lists what it GIVES UP: "players", "dollars" (this draft),
"dollars2027" (next draft). "grade"/"note" are one fan's opinion per side;
optional "detail" is the sub-line shown under a traded player on the card
(use it in season, when his lock-time keeper price no longer says anything).
"""

START_PURSE = 200


def fmt_money(x):
    return int(x) if x == int(x) else x


# 2026 trades, offseason and in season. Each side's "players"/"dollars" is what it GIVES UP;
# in a two-team trade those go to the other side. Roster moves are applied to
# the rosters read from the workbook (a keeper's status/cost follows him) and
# purse changes are derived from the dollars — the workbook is left untouched so
# its historical formula caches stay intact. "grade"/"note" are my hand-authored
# take per side; the site also shows the objective value each side received.
TRADES = [
    {
        "date": "2026-08-16",
        "summary": "Paw traded Kenneth Gainwell to Centersup for $2 in 2026 draft budget.",
        "sides": {
            "Paw": {"players": ["Kenneth Gainwell"], "dollars": 0, "grade": "B+",
                    "note": "A $3 body on a roster with almost no keeper room to spare. He "
                            "was never going to be kept here, so $2 is free money — just "
                            "not very much of it."},
            "Centersup": {"players": [], "dollars": 2, "grade": "B-",
                    "note": "Two dollars for depth that doesn't change their keeper "
                            "picture. Harmless at the price, but it is money spent on a "
                            "player likely bound for the auction pool anyway."},
        },
    },
    {
        "date": "2026-08-25",
        "summary": "Paw traded Christian Watson to the Pu Pu Platters for $3 in 2026 and $1 in 2027.",
        "sides": {
            "Paw": {"players": ["Christian Watson"], "dollars": 0, "dollars2027": 0,
                    "grade": "A-",
                    "note": "Another asset Paw could never use. Their two year-two "
                            "contracts eat almost the whole keeper cap, so Watson's price "
                            "was surplus with no room to bank it. Four dollars across two "
                            "drafts for a player this roster was never keeping is clean "
                            "profit."},
            "The Pu Pu Platters": {"players": [], "dollars": 3, "dollars2027": 1, "grade": "C+",
                    "note": "Four dollars for a sixth interchangeable cheap receiver. "
                            "Watson lands in the same price band as Hunter, Pearsall, "
                            "Boutte, Dike and Horton and doesn't change what the Chovies "
                            "can realistically keep."},
        },
    },
    {
        "date": "2026-08-17",
        "summary": "Ben Fong Torres traded the rights to Ashton Jeanty to the Magic Rats for $3 in 2026 and $1 in 2027.",
        "sides": {
            "Ben Fong Torres": {"players": ["Ashton Jeanty"], "dollars": 0, "dollars2027": 0,
                    "grade": "A-",
                    "note": "The best kind of sale — an asset worth nothing to the "
                            "seller. A $45 back was never going to fit what "
                            "Ben Fong Torres wanted to do with their cap, so he was "
                            "always being released. Turning that into $4 is "
                            "free money."},
            "Magic Rats": {"players": [], "dollars": 3, "dollars2027": 1, "grade": "C-",
                    "note": "The purchase that constrained everything after it. Jeanty is "
                            "priced $7 above his own ADP, so he costs more than he returns, "
                            "and acquiring him by trade effectively commits them to that "
                            "price. Paying $4 for the right to spend $45 on a below-market "
                            "keeper is a bet on the player outrunning the number — and it "
                            "narrowed what they could do later."},
        },
    },
    {
        "date": "2026-09-02",
        "summary": "The Pu Pu Platters traded Dylan Sampson, $1 in 2026 and $1 in 2027 "
                   "to Chance for Quentin Johnston.",
        "sides": {
            "The Pu Pu Platters": {"players": ["Dylan Sampson"], "dollars": 1, "dollars2027": 1,
                    "grade": "C+",
                    "note": "Two dollars for a lateral. Both are $1-2 keepers sitting "
                            "exactly at their market, so the cash is the only thing that "
                            "genuinely moves here."},
            "Chance": {"players": ["Quentin Johnston"], "dollars": 0, "dollars2027": 0,
                    "grade": "B+",
                    "note": "Took the money on a swap of equivalents. Neither man changes a "
                            "keeper board, and Sampson lands in a backfield that needed "
                            "young legs more than Chance needed a sixth receiver."},
        },
    },
    {
        "date": "2026-09-02",
        "summary": "AFRESHAYPEPPER ASAYWHEN traded Omarion Hampton to Juice for $4 in 2026.",
        "sides": {
            "AFRESHAYPEPPER ASAYWHEN": {"players": ["Omarion Hampton"], "dollars": 0, "grade": "B+",
                    "note": "Sold into a forced choice and got paid for it. Achane's "
                            "year-two contract makes the top of AFRESHAYPEPPER's backfield crowded and "
                            "expensive, and Hampton and Walker were never both comfortable "
                            "underneath it. Turning the surplus one into $4 of auction cash "
                            "is a clear gain."},
            "Juice": {"players": [], "dollars": 4, "grade": "C+",
                    "note": "A fair player at a slightly rich price. Hampton is a useful "
                            "keeper, but he displaces nearly as much value as he adds, so "
                            "$4 is a couple of dollars more than the upgrade is actually "
                            "worth."},
        },
    },
    {
        "date": "2026-09-04",
        "summary": "Paw traded Travis Etienne Jr. to Centersup for $2 in 2026 "
                   "and $2 in 2027.",
        "sides": {
            "Paw": {"players": ["Travis Etienne Jr."], "dollars": 0, "dollars2027": 0,
                    "grade": "A-",
                    "note": "The cleanest sale of the offseason. With two mandatory "
                            "contracts consuming nearly the entire cap, Etienne's surplus "
                            "was unusable — keeping him would have meant going over and "
                            "paying luxury tax on top. He returned $4 for a player Paw had "
                            "no way to keep. The only ding is that a capped-out seller has "
                            "no leverage, and the league knew it."},
            "Centersup": {"players": [], "dollars": 2, "dollars2027": 2, "grade": "A-",
                    "note": "The buyer with the room the seller lacked. Centersup carry no "
                            "mandatory contracts, so their cap is entirely discretionary, "
                            "and Etienne is genuinely cheap against his market — the best "
                            "value any buyer got this offseason. He also fills the one real "
                            "hole: behind Gibbs they were running $1-3 flyers."},
        },
    },
    {
        "date": "2026-09-04",
        "summary": "Silent Pugios traded Drake London to the Magic Rats for $7 in "
                   "2026 and $2 in 2027.",
        "sides": {
            "Silent Pugios": {"players": ["Drake London"], "dollars": 0, "dollars2027": 0,
                    "grade": "B+",
                    "note": "Sold at close to full value and kept next year clean. London "
                            "is a contract renewal, so keeping him signs a new two-year "
                            "deal on a roster already carrying a locked receiver. Getting "
                            "roughly what he was worth, without taking on that 2027 "
                            "commitment, is good business."},
            "Magic Rats": {"players": [], "dollars": 7, "dollars2027": 2, "grade": "C",
                    "note": "Nine dollars that buys little this year. Their earlier Jeanty "
                            "commitment is what makes it awkward — two big keeper prices "
                            "don't sit comfortably under one cap alongside what they "
                            "already had, so London mostly substitutes rather than adds. "
                            "The real return is 2027, where he renews meaningfully cheaper "
                            "and is three years younger. Sound plan, expensive route to it."},
        },
    },
    {
        "date": "2026-12-09",
        "summary": "Magic Rats traded Brock Purdy to House Bom for $4 in 2027 draft budget.",
        "sides": {
            "Magic Rats": {
                "players": ["Brock Purdy"], "dollars": 0, "dollars2027": 0,
                "detail": {"Brock Purdy": "QB · SF · QB3 in the league this season, 27.5 a game · "
                                          "a $1 waiver claim in week 2 · keepable at market value in 2027"},
                "grade": "B+",
                "note": "A $1 September claim sold for $4 of next year's money, which is the right call "
                        "for a 3–10 team whose season ended weeks ago: the league's best pickup (QB3, "
                        "277 points on this roster) was worth nothing to a team with nothing to play "
                        "for, and as a pickup he carries no keeper surplus by rule — next summer he "
                        "costs whatever ESPN says. Clean profit. The only quibble is the price: a QB3 "
                        "on a five-week sale to a buyer in a three-way race could have fetched a bit more.",
            },
            "House Bom": {
                "players": [], "dollars": 0, "dollars2027": 4,
                "grade": "A-",
                "note": "Four dollars of 2027 budget and a $1 receiver he was never keeping buys a "
                        "six-point-a-week upgrade at quarterback (Purdy 27.5 a game, Bryce Young 21.2) "
                        "for a team tied at 6–7 for the last playoff spot with the fewest points of the "
                        "three, playing both rivals head-to-head in the next three weeks. The odds are "
                        "still only one in five, so the likeliest outcome is four dollars for five weeks "
                        "of a quarterback — but the downside is capped there, and Purdy is keepable at "
                        "market value next summer with no contract strings in a league that prices "
                        "quarterbacks cheap.",
            },
        },
    },
]


def forward_rows(season, trades=None):
    """Next-year budget rows per team from the dollars traded forward, with a
    running balance from $200 -- the next-year half of refresh_data.build_budgets,
    kept here so the cloud refresh can republish it without the workbook.
    Returns {team: {"rows", "final", "net"}} for teams that have rows."""
    trades = TRADES if trades is None else trades
    rows = {}

    def add(team, other, date, delta, why):
        rows.setdefault(team, []).append({"date": date, "delta": fmt_money(delta), "with": other,
                                          "why": why, "note": None, "season": season})

    key = f"dollars{season + 1}"
    for tr in trades:
        names = list(tr["sides"])
        if len(names) != 2:
            continue
        for i, name in enumerate(names):
            other = names[1 - i]
            got = tr["sides"][other].get("players") or []
            label = ", ".join(got)
            d = tr["sides"][name].get(key, 0)
            if not d:
                continue
            add(name, other, tr["date"], -d, f"Paid for {label}" if label else f"Cash to {other}")
            add(other, name, tr["date"], d, f"Sold {label}" if label else f"Cash from {name}")
    out = {}
    for team, r in rows.items():
        r = sorted(r, key=lambda x: (x["date"], -abs(x["delta"])))
        bal = float(START_PURSE)
        for x in r:
            bal += x["delta"]
            x["balance"] = fmt_money(bal)
        out[team] = {"rows": r, "final": fmt_money(bal), "net": fmt_money(bal - START_PURSE)}
    return out
