---
description: Every request carries your secret key in a header.
---

# Authentication

Send your key as a bearer token:

```bash
curl https://api.kestrel.example/v3/events \
  -H "Authorization: Bearer $KESTREL_KEY"
```

> [!WARNING]
> Treat the key like a password. Never put it in code that runs in a browser.

<details>
<summary>Rotating a key</summary>

Create a new key, deploy it, then delete the old one.

</details>
