# SellerPiece

**Know your numbers. Control your operations. Grow with confidence.**

SellerPiece is an independent seller management and analytics platform being built by **Reyo Studio** for Amazon sellers, starting with Amazon India.

The goal is simple: give sellers a single workspace to understand their business, manage their catalog, monitor inventory, and make informed decisions without jumping between spreadsheets and disconnected tools.

> **Project status:** Active development · Pre-beta · Not yet production-ready for external sellers.

## Why SellerPiece?

Revenue is not profit. A growing catalog is not necessarily a healthy catalog. And automating a bad decision only makes it happen faster.

SellerPiece is being designed around reliable financial data, transparent calculations, and seller-controlled automation. It aims to help sellers understand what happened, why it happened, and what deserves their attention next.

## Product roadmap

| Module | Intended capabilities | Status |
| --- | --- | --- |
| Business dashboard | Sales, orders, performance trends and operational insights | In development |
| Profit & loss | Revenue, Amazon fees, refunds, product costs, packaging and contribution profit | Foundation implemented; live reconciliation pending |
| Inventory | SKU-level stock visibility and replenishment insights | In development |
| Catalog management | Listing review, product organization and bulk editing | In development |
| Bulk operations | Reviewable jobs, progress tracking and controlled execution | In development |
| Repricing | Cost-aware pricing recommendations and seller-defined safeguards | Planned; live writes disabled |
| Advertising | Campaign reporting and profitability insights | Planned |
| Reports & exports | Business data exports and reconciliation workflows | In development |
| Seller onboarding | Secure Amazon authorization and isolated seller workspaces | Pending production qualification |

The roadmap describes intended capabilities, not a guarantee that every feature is currently available.

## Built around trustworthy data

SellerPiece is designed to follow these principles:

- **Profit is not a payout.** Sales, settlement transfers, taxes, fees, refunds and expenses are treated as distinct financial concepts.
- **Missing costs are not zero.** Incomplete cost information must be surfaced rather than silently converted into overstated profits.
- **Read before writing.** Initial Amazon integration prioritizes read-only access and reconciliation.
- **Sellers remain in control.** Sensitive marketplace changes should require appropriate permissions, review and explicit approval.
- **Protected listings stay protected.** Bulk operations and automation must respect seller-defined exclusions.
- **Security is a launch requirement.** Seller isolation, credential protection, access controls and recovery procedures must be validated before external onboarding.

## Planned public beta

SellerPiece is intended to progress from internal testing to a controlled seller beta, followed by broader public access once the necessary technical, security and Amazon authorization requirements are satisfied.

The proposed introductory public beta period is **six months of free access to the core platform**, beginning when public beta access actually launches. Availability may expand gradually as the platform is tested and infrastructure capacity permits.

During the beta, the focus will be on:

- Accurate reporting and financial reconciliation against real seller data.
- Reliability, performance and usability across different catalog sizes.
- Feedback from sellers and prioritization of practical features.
- Secure onboarding and carefully controlled automation.

Long-term pricing and any usage limits will be announced separately. Free beta access is not a promise of permanent free service. Beta availability and timing remain subject to readiness and applicable Amazon requirements.

## Technology

SellerPiece is being developed with:

- **Frontend:** React, TypeScript and Vite
- **Backend:** Node.js and Express
- **Database and authentication:** Supabase and PostgreSQL
- **Deployment:** Vercel
- **Marketplace integration:** Amazon Selling Partner API (SP-API)

The engineering approach emphasizes automated tests, explicit permission boundaries, auditable workflows and staged releases. Production behavior must be validated independently of local or preview test results.

## Development status

Current priorities are qualifying the internal founder MVP, verifying live Amazon authorization and financial reconciliation, and completing security and operational readiness checks.

External seller onboarding, autonomous marketplace changes and billing are not represented as production-ready. Public availability will be announced after the required release gates are met.

## Feedback and access

Seller feedback will be an important part of the beta. Public access instructions and official support channels will be announced when available.

Please do not post seller credentials, access tokens, customer information, order records or confidential financial data in public GitHub issues, discussions or pull requests.

## Source code and licensing

Public availability of the SellerPiece service does not by itself make its source code open source. Any permissions to use, modify or redistribute repository contents are governed by an applicable license or explicit permission from the rights holder. This README does not grant a software license.

## Independence

SellerPiece is an independent product. It is not affiliated with, endorsed by or operated by Amazon. Amazon and its related marks belong to their respective owners.

---

**Built by Reyo Studio. Built for sellers.**

*The SellerPiece is real. 🏴‍☠️*
