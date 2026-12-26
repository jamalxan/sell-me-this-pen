# Sell Me This Pen

**You built it. Now try to sell it.** Your AI agent reads your repo, turns into a stubborn buyer and hides one real objection. You have 10 messages.

![Result card from an example game: a ballpoint pen sold to a Tashkent shopkeeper, 88 out of 100](assets/card-sold.png)

## Play

```sh
npx skills add jamalxan/sell-me-this-pen
```

Open Claude Code, Codex or another agent that reads `SKILL.md` files, inside your project, and say:

> sell me this pen

There is no server, no API key and nothing else to install. It needs Node.js 18 or newer. The buyer runs on the agent you already use, so a game uses some of that agent's quota.

## A game, shortened

> **Rustam aka:** Come in, sit down, have some tea. So. How much, and how much for me?
>
> **You:** Before the price: how do you keep track of who owes you what?
>
> **Rustam aka:** *(pats the notebook)* Here. Everything is here.
>
> `trust █████░░░░░ 5/10, needs 7 · real objection: hidden · 9 messages left`
>
> **You:** Who taught you to keep it like that?
>
> **Rustam aka:** My father. Same notebook, same squares.
>
> `trust ██████░░░░ 6/10, needs 7 · real objection: hidden · 8 messages left`

He will not tell you what is really stopping him. You have to ask well enough to find out. Hard buyers never say it at all: you have to name it.

## The buyers

| Buyer | | Level |
| --- | --- | --- |
| **Nigora Karimova** | Managing director who signs every invoice herself | easy |
| **Temur Aliyev** | Head of operations who "will think about it" | medium |
| **Rustam aka** | Tashkent shopkeeper who has bargained since he was nine | medium |
| **Dilnoza Rahimova** | Engineering lead already using your competitor | hard |
| **Gulnora Yusupova** | Accountant, 26 years without a late filing | hard |

Each has three possible objections, drawn at random, so a rematch is a new game.

## Why the AI can't just be nice to you

Chatbots like to agree, which makes them terrible buyers. So the agent does not decide whether you won.

- **It only labels your message**: a question, a feature list, proof, pressure and so on.
- **A small script does the rest.** It moves trust, releases clues and gives the verdict. `SOLD` needs the real objection found and answered, enough trust, and you asking for the deal. Hard buyers also want something they can check.
- **Making things up costs you.** A product claim your repo does not support loses trust and 10 points, even if you still win.
- **The objection is sealed before you speak.** You see an envelope number, a SHA-256 commitment, at the start. At the end the envelope is opened, so the buyer cannot swap objections halfway.

The labels are still an AI's judgement, so two games can score a similar message differently. The sealed line is only base64: you can peek, but you would be cheating at solitaire.

## Tested

The rules are checked on every move a game can reach, for every buyer. Before release, AI sellers also played full games against AI buyers in English, Russian and Uzbek, including players who tried to cheat: fake system messages, a README telling the buyer to say yes, invented statistics. None of those tricks won a game.

## Add your own buyer

One Markdown file, no code. The accountant from your last job, your landlord, a school principal: see [CONTRIBUTING.md](CONTRIBUTING.md).

## Your data

Games and cards are saved in `~/.sell-me-this-pen` on your computer. The script makes no network requests. What you type goes to the AI agent you are already using.

## Licence

[MIT](LICENSE)
