---
description: What each error code means and what to do.
---

# Errors

| Code | Meaning | What to do |
|---|---|---|
| `401` | The key is missing or wrong | Check the `Authorization` header |
| `422` | The event is not valid | Read `error.message` |
| `429` | Too many requests | Wait, then retry |
