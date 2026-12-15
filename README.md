# Shopify AI Support

An AI support agent for a Shopify store, in two parts: a **chat widget** on the store that answers from your help pages and checks orders, and an **email assistant** for the support inbox that resends downloads, drafts replies and sends refund requests to Slack for a person to approve.

**Live demo:** https://deeloc206.github.io/shopify-ai-support/ (press **▶ Play the demo** for a one-minute walkthrough, then try it yourself)

> Demo project with sample data (a fictional store selling digital downloads). The live demo uses an in-browser rules and retrieval engine so it works without API keys; in production the replies are written by Claude or OpenAI through the n8n workflows in `n8n/`.

## The problem
Stores selling digital products get the same emails every day: "where is my download link", "can I use this font in a logo", "I bought it twice". Each one means opening Shopify, finding the order and writing a reply, and customers wait until the next working day for something they already paid for.

## What it does
**Store chat**
- Answers questions about files, licenses and policies only from your help articles, and names the article
- Checks an order only after the visitor gives a matching order number **and** checkout email; otherwise it shares nothing
- Resends the download page for a paid order
- Never gives refunds itself: it collects the order and sends the request to your team in Slack
- Refuses off-topic requests and hands anything it doesn't know to a person

**Support inbox (Gmail)**
- Classifies each new email: download problem, refund, license question, product question, complaint, sales pitch
- Finds the sender's orders in Shopify
- Sends safe replies automatically (download page for a paid order, answers fully covered by the help articles)
- Saves everything else as a Gmail draft for one-click sending
- Refunds: posts to Slack with the order facts, the AI's recommendation and Approve / Decline buttons. Approve creates the refund in Shopify and sends the reply
- Upset customers and cases it can't handle go to a person in Slack with a drafted reply
- Logs every email in Google Sheets and labels it in Gmail

## How it works
```mermaid
flowchart LR
  subgraph Chat
    V[Visitor] --> W[Chat widget] --> N1[n8n webhook]
    N1 -->|order no. + email| S1[(Shopify orders)]
    N1 --> K1[Help articles] --> C1[Claude: reply + action]
    C1 -->|resend| G1[Gmail: download page]
    C1 -->|refund / unsure| SL1[Slack]
  end
  subgraph Email
    M[New email in Gmail] --> S2[(Shopify orders by sender)]
    S2 --> C2[Claude: classify + draft]
    C2 --> R{Your rules}
    R -->|safe| A[Send reply]
    R -->|check| D[Gmail draft]
    R -->|refund| AP[Slack Approve / Decline] -->|approve| RF[Shopify refundCreate]
    R -->|person| P[Slack + draft]
    A & D & RF & P --> L[(Google Sheets log)]
  end
```
The safety rules are applied in code, not only in the prompt: unverified orders are never shown, refunds always wait for a person, and a reply that quotes a price is never sent automatically.

## Stack
n8n · Shopify Admin GraphQL API · Gmail · Slack · Google Sheets · Claude or OpenAI · a small JavaScript widget (no dependencies)

## Repository
| Path | What |
|---|---|
| `index.html`, `app.js`, `engine.js`, `guide.js`, `guide.css` | Live demo page with the guided walkthrough (static, GitHub Pages) |
| `widget/shopify-chat-widget.js` | Production chat widget for the Shopify theme |
| `n8n/shopify-chat.json` | Workflow: chat webhook, order check, help articles, Claude, resend / Slack handoff |
| `n8n/support-email.json` | Workflow: Gmail trigger, Shopify lookup, Claude, rules, send / draft / Slack approval / refund, log |
| `n8n/help-articles-sample.md` | Sample help articles (`## Title` per article) |
| `n8n/*-template.csv` | Column headers for the Google Sheets tabs |

## Run the demo locally
Open `index.html`, or run `npx serve .`.

## Deploy
1. **Shopify:** create an app for your store in the Shopify Dev Dashboard with the `read_orders` scope (and `write_orders` for refunds), install it on the store and get an Admin API access token. Since January 2026 new custom apps are made in the Dev Dashboard; a store that already has a legacy custom app can use that app's token.
2. **n8n credentials:** Header Auth named `X-Shopify-Access-Token` with the token; Anthropic; Gmail OAuth2; Slack; Google Sheets.
3. **n8n environment variables:** `SHOP_DOMAIN` (your-store.myshopify.com), `STORE_NAME`, `STORE_ORIGIN` (your store URL, for the widget), `KB_MARKDOWN_URL` (where the help articles are hosted), `ANTHROPIC_MODEL` (the Claude model you use), `SUPPORT_SHEET_ID`, `SLACK_SUPPORT_CHANNEL`, `SLACK_APPROVALS_CHANNEL`, `GMAIL_HANDLED_LABEL_ID`, `SIGNATURE_NAME`, `REFUND_DAYS` (default 14), `AUTO_SEND` (`true` or `false`).
4. Create a Google Sheet with tabs `support_log` and `chat_handoffs` (headers in the CSV templates) and a Gmail label `ai-handled`.
5. Import both workflows, connect the credentials, and run the email workflow with `AUTO_SEND=false` first to compare its drafts with real replies.
6. Upload `widget/shopify-chat-widget.js` to the theme assets and add before `</body>` in `theme.liquid`:
   ```liquid
   <script src="{{ 'shopify-chat-widget.js' | asset_url }}" data-endpoint="https://your-n8n.example/webhook/shopify-chat"></script>
   ```

Download links: the workflows send the order's status page, where Shopify's Digital Downloads app (and most delivery apps) list the files. Resetting a download limit is done in the delivery app, so the demo sends that case to a person.

The workflows are templates checked for structure; connect your own credentials and test before going live.

## License
MIT
