# Add a buyer

1. Copy `skills/sell-me-this-pen/buyers/nigora-karimova.md` to `buyers/<your-id>.md` in the same folder.
2. Change everything in it.
3. Run `npm run lint:buyers` and `npm test`.
4. Play one full game against your buyer, then open a pull request with the result card.

## What makes a good buyer

- **The objection is something people hide.** "Too expensive" is what they say. "I was blamed for the last one" is why.
- **It works for any product**, from a database to a ballpoint pen.
- **The clues are fair.** After both clues, a careful listener should be able to guess.
- **`resolved when` is specific**, so the agent can tell a real answer from "don't worry about it".
- **The person is not a stereotype.** Give them a job, a history and a reason. Base them on a type of person you have really sold to, never on a named real person.

## Fields

| Field | Values |
| --- | --- |
| `id` | kebab-case, same as the file name |
| `difficulty` | `easy`, `medium` or `hard` |
| `start_trust` | 2 to 5 |
| `needs_trust` | 6 to 9 |
| Secrets | at least 2, each with an objection, two clues and `resolved when` |

## Changing the rules

The rules are in `scripts/engine.mjs` and have no side effects. Tests check that every buyer can be beaten, and that pitching, discounts or pressure alone never win. Keep both true.
