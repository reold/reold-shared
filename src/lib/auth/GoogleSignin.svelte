<script lang="ts">
  import { onMount } from "svelte";
  import { authStatus, currentUser, ensureAuth, startGoogleAuthPopup, logout } from "./auth.ts";

  onMount(() => { ensureAuth(); });

  async function startPopupFlow() {
    try {
      await startGoogleAuthPopup();
    } catch {
      // Popup was blocked (redirect fallback already fired) or the user closed it.
    }
  }
</script>

{#if $authStatus === "unknown"}
  <div class="auth-skeleton" aria-hidden="true"></div>
{:else if $currentUser && $currentUser.provider === "google"}
  <!-- Connected state. Google avatar claim is a full URL, unlike Discord's hash. -->
  <div class="google-connected">
    {#if $currentUser.avatar}
      <img src={$currentUser.avatar} alt="" class="avatar" referrerpolicy="no-referrer" />
    {:else}
      <div class="avatar placeholder">?</div>
    {/if}
    <span class="label">
      Connected as <strong>{$currentUser.username}</strong>
    </span>
    <button class="disconnect-btn" onclick={() => logout("google")}>
      Disconnect
    </button>
  </div>
{:else if $authStatus === "signed-out"}
  <!-- Sign-in button: signed-in via the other provider renders nothing. -->
  <button class="google-btn" onclick={startPopupFlow}>
    <svg class="google-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">
      <path fill="#FFC107" d="M43.611 20.083H42V20H24v8h11.303c-1.649 4.657-6.08 8-11.303 8-6.627 0-12-5.373-12-12s5.373-12 12-12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 12.955 4 4 12.955 4 24s8.955 20 20 20 20-8.955 20-20c0-1.341-.138-2.65-.389-3.917z"/>
      <path fill="#FF3D00" d="M6.306 14.691l6.571 4.819C14.655 15.108 18.961 12 24 12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 16.318 4 9.656 8.337 6.306 14.691z"/>
      <path fill="#4CAF50" d="M24 44c5.166 0 9.86-1.977 13.409-5.192l-6.19-5.238C29.211 35.091 26.715 36 24 36c-5.202 0-9.619-3.317-11.283-7.946l-6.522 5.025C9.505 39.556 16.227 44 24 44z"/>
      <path fill="#1976D2" d="M43.611 20.083H42V20H24v8h11.303c-.792 2.237-2.231 4.166-4.087 5.571l6.19 5.238C36.971 39.205 44 34 44 24c0-1.341-.138-2.65-.389-3.917z"/>
    </svg>
    <span class="btn-text">Continue with Google</span>
  </button>
{/if}

<style>
  .auth-skeleton { width: 13.5rem; height: 2.5rem; border-radius: var(--reold-auth-radius, 0.5rem); background: var(--reold-auth-hover-bg, rgba(128,128,128,0.25)); opacity: 0.5; }
  .google-btn {
    --_bg: var(--reold-auth-bg, black);
    --_fg: var(--reold-auth-fg, white);
    --_border: var(--reold-auth-border, #d1d5db);
    --_hover-bg: var(--reold-auth-hover-bg, #111);
    display: flex;
    align-items: center;
    background: var(--_bg);
    color: var(--_fg);
    border: 1px solid var(--_border);
    border-radius: var(--reold-auth-radius, 0.5rem);
    padding: 0.5rem 1.5rem;
    font-size: 0.875rem;
    font-weight: 500;
    font-family: var(--reold-auth-font, "Inter Variable", Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif);
    cursor: pointer;
    transition:
      background 0.15s,
      box-shadow 0.15s;
  }
  .google-btn:hover {
    background: var(--_hover-bg);
  }
  .google-btn:focus {
    outline: none;
    box-shadow: 0 0 0 2px rgba(107, 114, 128, 0.5);
  }
  .google-icon {
    width: 1.5rem;
    height: 1.5rem;
    margin-right: 0.5rem;
  }
  .btn-text {
    font-family: var(--reold-auth-font, "Inter Variable", Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif);
  }

  .google-connected {
    --_muted: var(--reold-auth-muted, #d1d5db);
    display: flex;
    align-items: center;
    gap: 0.5rem;
    font-size: 0.875rem;
    font-family: var(--reold-auth-font, "Inter Variable", Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif);
    color: var(--_muted);
  }
  .avatar {
    width: 1.25rem;
    height: 1.25rem;
    border-radius: 9999px;
  }
  .avatar.placeholder {
    width: 1.25rem;
    height: 1.25rem;
    border-radius: 9999px;
    background: #4b5563;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 0.75rem;
    color: white;
  }
  .label {
    color: inherit;
  }
  .disconnect-btn {
    background: none;
    border: none;
    color: var(--reold-auth-danger, #f87171);
    text-decoration: underline;
    cursor: pointer;
    font-family: var(--reold-auth-font, "Inter Variable", Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif);
  }
  .disconnect-btn:hover {
    color: var(--reold-auth-danger-hover, #fca5a5);
  }

  /* Light defaults; host apps can override any --reold-auth-* variable,
     or force light with data-theme="light" on an ancestor. */
  @media (prefers-color-scheme: light) {
    .google-btn {
      --_bg: var(--reold-auth-bg, #fff);
      --_fg: var(--reold-auth-fg, #111827);
      --_border: var(--reold-auth-border, #d1d5db);
      --_hover-bg: var(--reold-auth-hover-bg, #f3f4f6);
    }
    .google-connected {
      --_muted: var(--reold-auth-muted, #374151);
    }
    .avatar.placeholder {
      background: #e5e7eb;
      color: #374151;
    }
    .disconnect-btn {
      color: var(--reold-auth-danger, #dc2626);
    }
    .disconnect-btn:hover {
      color: var(--reold-auth-danger-hover, #b91c1c);
    }
  }
  :global([data-theme="light"]) .google-btn {
    --_bg: var(--reold-auth-bg, #fff);
    --_fg: var(--reold-auth-fg, #111827);
    --_border: var(--reold-auth-border, #d1d5db);
    --_hover-bg: var(--reold-auth-hover-bg, #f3f4f6);
  }
  :global([data-theme="light"]) .google-connected {
    --_muted: var(--reold-auth-muted, #374151);
  }
  :global([data-theme="light"]) .avatar.placeholder {
    background: #e5e7eb;
    color: #374151;
  }
  :global([data-theme="light"]) .disconnect-btn {
    color: var(--reold-auth-danger, #dc2626);
  }
  :global([data-theme="light"]) .disconnect-btn:hover {
    color: var(--reold-auth-danger-hover, #b91c1c);
  }
</style>
