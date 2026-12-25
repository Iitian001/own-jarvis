---
name: pricing-check
title: Pricing check
description: Finds a price for a product or service and works out if the business earns money on each sale: what is left per customer, how many are needed, how long until a new customer pays back. Use for pricing, margins, break-even.
gives: A price to try, a small table with what is left per sale and how many sales cover the costs, what happens when things go worse, and a fair way to test the price.
words: pricing for my, pricing of my, my pricing, pricing strategy, set my price, set the price of my, what price should I, price should I ask, how much should I charge customers, charge for my, unit economics, break even, profit margin, profit per customer, raise my prices, increase my prices, am I too cheap, customer acquisition cost, customer lifetime value, subscription price for my, kitna charge karu, price kitna rakhu, kitna daam rakhu, munafa kitna, what should I charge, price badha du, how much can I charge
example: Help me with the pricing of my online course
agents: council, missions
tools: calculate, web_search, read_page, convert_currency, read_file, show_card, save_note, write_file, remind, use_skill
source: own text
licence: own text
changed: Nothing is copied. It was written for Jarvis from general, well-known practice; the numbers in it are made-up examples to show the sums.
---

# Pricing check

A price is a guess that gets tested. But whether money is left after a sale is a sum, and that sum comes first. Do every sum with `calculate`, never in your head, and show it in one line.

## 1. Collect

Take what he already said, or what stands in his file (`read_file`). Ask for the rest one at a time. A "don't know" is fine: use a careful guess, call it **guess**, and list it at the end.

1. What does one customer buy, and how often: once, each month, per use?
2. What does it cost him each time somebody buys: material, delivery, payment fee, support, his own hours?
3. What does he pay every month whether he sells or not: rent, tools, wages, himself?
4. How many does he sell now, or how many could he really serve?
5. What does he spend to win one new customer, in money and hours?
6. What do they use today instead, and what does that cost them?

Always settle: which currency, and **with or without tax**. Work without the tax he passes on to the state. If he pays himself nothing, put in what he would have to pay somebody else; else the business only looks healthy.

## 2. The sums

| Name | Sum | Tells |
|---|---|---|
| Left per sale | price - cost of that sale | must be above zero, more sales do not repair it |
| Margin | left per sale / price | how much of each unit of money stays |
| Break-even | fixed costs per month / left per sale | sales needed each month before he earns |
| Cost to win one | all selling costs of a time / new customers of that time | with his hours in it |
| Pay-back | cost to win one / left per customer and month | months until a new customer has paid for himself |
| Stay | 1 / share that leaves each month | months a customer stays, on average |
| Worth of one | left per month x stay | compare with the cost to win one |

**Made-up example, never use its numbers:** price 1,000 a month, cost 300, so 700 left and a margin of 70%. Fixed costs 140,000: break-even at 200 customers. Winning one costs 2,100: paid back after 3 months. 5% leave each month: they stay about 20 months and bring 14,000.

How to read it:

- Left per sale at or below zero: stop here. A higher price, a cheaper way to deliver, or no business.
- Break-even above what he can serve or find: the price or the fixed costs are wrong, not the marketing.
- Pay-back longer than his cash lasts: he can grow himself broke. Payment in advance helps.
- "Worth is about three times the cost to win one" is a common rule of thumb, not a law. With under a few months of customers the share that leaves is a guess, so the worth is one too. Say so.

## 3. Three lines for the price

- **Floor:** cost of a sale plus its part of the fixed costs. Below it only on purpose, and with an end.
- **Ceiling:** what the problem costs the customer today, in money and hours. Nobody pays more than that for long.
- **Neighbours:** two to five prices of what people use instead. `web_search` and `read_page`, with address and date, and what is included. `convert_currency` when needed; the same product often has another price in another country. For a full look load `competitor-research` with `use_skill`.

Between floor and ceiling the place depends on how sure the customer is of the result. Proof raises a price more than features do.

## 4. The shape

| Shape | Fits when |
|---|---|
| Once | a finished thing, little care afterwards |
| Monthly or yearly | the use comes back every month |
| Per use or per piece | big and small customers differ a lot |
| Setup plus monthly | much work at the start |
| Done by hand at a fixed price | the first five to ten customers, to learn what really costs time |

One or two offers at the start, three at most. They differ in something the customer notices, not in twenty small ticks. The price stands where people look for it, with what is not included.

## 5. What if it goes worse

Work out left per sale and break-even again for: price 10% lower, price 10% higher, half the sales, costs 20% higher, twice as many leaving. Show only the lines that change the decision.

Say what a discount really costs: with a margin of 70%, 10% off means about 17% more sales for the same money (700 / 600). With a margin of 30% it is half as many again (300 / 200).

## 6. Test it fairly

- Name the price to the next five real buyers, say nothing more, and write down what they do. "Expensive" with a purchase is a yes.
- Nobody ever flinches: probably too low. Everybody leaves at the price: first ask what they compare it with.
- New price for new customers first. Old ones hear it early, with the reason and the day.
- No made-up "was" prices, no false countdowns, no hidden costs at the end, no cancelling that is hard to find. In many countries that is not allowed, and it costs trust everywhere.

## 7. The result

Say in two sentences: the price to try and what is left of it. Then the table with `show_card`: price, cost, left, margin, break-even, pay-back, each with **known** or **guess**. Below it:

- the guess that moves the result most, and how to replace it with a fact this week
- the test: which price, to whom, how many, until which day, and what would make him change it
- **ask an adviser about:** which tax applies and from which turnover (GST in India, VAT or sales tax elsewhere), whether shown prices must include it, invoices, refund and withdrawal rights, customers in other countries, and money received from abroad. Do not state a rate or limit from memory

Offer to keep it with `save_note`, or as a .csv for a spreadsheet with `write_file`, and a `remind` for the end of the test.
