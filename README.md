# Reold Shared Modules
This repo contains some commonly used modules in Reold web apps. Some of these include authentication logic, components, etc. It is built completely using SvelteKit.

## `/auth` basics
```svelte
<script>
  import { onMount } from 'svelte';
  import { initAuth, processAuthFromUrl } from 'reold-shared';

  onMount(() => {
    processAuthFromUrl(); // handle redirect fallback first
    initAuth();           // then verify/refresh any existing token
  });
</script>
```
## Google sign-in
Same flow as Discord, same Reold JWT. Render both buttons and let the user pick:

```svelte
<script>
  import { DiscordSignin, GoogleSignin } from 'reold-shared';
</script>

<DiscordSignin />
<GoogleSignin />
```

Signed out, both buttons show. Signed in via one provider, only that
provider's connected state shows — the other button renders nothing.

Backend + deploy steps: see `CONTEXT.md` and `auth-worker/`.

## Theming sign-in components
`DiscordSignin` / `GoogleSignin` take no props and adapt automatically:
dark by default, light under `prefers-color-scheme: light` or an ancestor
with `data-theme="light"`. Host apps can override CSS custom properties
on any ancestor to match their own interface:

| Variable | Default (dark / light) | Controls |
| --- | --- | --- |
| `--reold-auth-bg` | `black` / `#fff` | Button background |
| `--reold-auth-fg` | `white` / `#111827` | Button text |
| `--reold-auth-border` | `#d1d5db` | Button border |
| `--reold-auth-hover-bg` | `#111` / `#f3f4f6` | Button hover background |
| `--reold-auth-radius` | `0.5rem` | Button corner radius |
| `--reold-auth-font` | Inter stack | Font family |
| `--reold-auth-muted` | `#d1d5db` / `#374151` | Connected-state text |
| `--reold-auth-danger` | `#f87171` / `#dc2626` | Disconnect link |
| `--reold-auth-danger-hover` | `#fca5a5` / `#b91c1c` | Disconnect hover |

```css
.my-app {
  --reold-auth-bg: #1e1e2e;
  --reold-auth-fg: #cdd6f4;
  --reold-auth-radius: 9999px;
  --reold-auth-font: "Space Grotesk", sans-serif;
}
```
