<script lang="ts">
  import { onMount } from "svelte";
  import { authStatus, currentUser, ensureAuth, startDiscordAuthPopup, logout } from "./auth.ts";

  onMount(() => { ensureAuth(); });

  async function startPopupFlow() {
    try {
      await startDiscordAuthPopup();
    } catch {
      // Popup was blocked (redirect fallback already fired) or the user closed it.
    }
  }
</script>

{#if $authStatus === "unknown"}
  <div class="auth-skeleton" aria-hidden="true"></div>
{:else if $currentUser && $currentUser.provider === "discord"}
  <!-- Connected state -->
  <div class="discord-connected">
    {#if $currentUser.avatar}
      <img
        src="https://cdn.discordapp.com/avatars/{$currentUser.pid || $currentUser.id}/{$currentUser.avatar}.png?size=32"
        alt=""
        class="avatar"
      />
    {:else}
      <div class="avatar placeholder">?</div>
    {/if}
    <span class="label">
      Connected as <strong>{$currentUser.username}</strong>
    </span>
    <button class="disconnect-btn" onclick={() => logout("discord")}>
      Disconnect
    </button>
  </div>
{:else if $authStatus === "signed-out"}
  <!-- Sign-in button: signed-in via the other provider renders nothing. -->
  <button class="discord-btn" onclick={startPopupFlow}>
    <svg
        class="discord-icon"
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 -28.5 256 256"
        preserveAspectRatio="xMidYMid"
      >
        <path
          d="M216.856339,16.5966031 C200.285002,8.84328665 182.566144,3.2084988 164.041564,0 C161.766523,4.11318106 159.108624,9.64549908 157.276099,14.0464379 C137.583995,11.0849896 118.072967,11.0849896 98.7430163,14.0464379 C96.9108417,9.64549908 94.1925838,4.11318106 91.8971895,0 C73.3526068,3.2084988 55.6133949,8.86399117 39.0420583,16.6376612 C5.61752293,67.146514 -3.4433191,116.400813 1.08711069,164.955721 C23.2560196,181.510915 44.7403634,191.567697 65.8621325,198.148576 C71.0772151,190.971126 75.7283628,183.341335 79.7352139,175.300261 C72.104019,172.400575 64.7949724,168.822202 57.8887866,164.667963 C59.7209612,163.310589 61.5131304,161.891452 63.2445898,160.431257 C105.36741,180.133187 151.134928,180.133187 192.754523,160.431257 C194.506336,161.891452 196.298154,163.310589 198.110326,164.667963 C191.183787,168.842556 183.854737,172.420929 176.223542,175.320965 C180.230393,183.341335 184.861538,190.991831 190.096624,198.16893 C211.238746,191.588051 232.743023,181.531619 254.911949,164.955721 C260.227747,108.668201 245.831087,59.8662432 216.856339,16.5966031 Z M85.4738752,135.09489 C72.8290281,135.09489 62.4592217,123.290155 62.4592217,108.914901 C62.4592217,94.5396472 72.607595,82.7145587 85.4738752,82.7145587 C98.3405064,82.7145587 108.709962,94.5189427 108.488529,108.914901 C108.508531,123.290155 98.3405064,135.09489 85.4738752,135.09489 Z M170.525237,135.09489 C157.88039,135.09489 147.510584,123.290155 147.510584,108.914901 C147.510584,94.5396472 157.658606,82.7145587 170.525237,82.7145587 C183.391518,82.7145587 193.761324,94.5189427 193.539891,108.914901 C193.539891,123.290155 183.391518,135.09489 170.525237,135.09489 Z"
          fill="#5865F2"
          fill-rule="nonzero"
        />
      </svg>
    <span class="btn-text">Continue with Discord</span>
  </button>
{/if}

<style>
  .auth-skeleton { width: 13.5rem; height: 2.5rem; border-radius: var(--reold-auth-radius, 0.5rem); background: var(--reold-auth-hover-bg, rgba(128,128,128,0.25)); opacity: 0.5; }
  .discord-btn {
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
  .discord-btn:hover {
    background: var(--_hover-bg);
  }
  .discord-btn:focus {
    outline: none;
    box-shadow: 0 0 0 2px rgba(107, 114, 128, 0.5);
  }
  .discord-icon {
    width: 1.5rem;
    height: 1.5rem;
    margin-right: 0.5rem;
  }
  .btn-text {
    font-family: var(--reold-auth-font, "Inter Variable", Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif);
  }

  .discord-connected {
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
    .discord-btn {
      --_bg: var(--reold-auth-bg, #fff);
      --_fg: var(--reold-auth-fg, #111827);
      --_border: var(--reold-auth-border, #d1d5db);
      --_hover-bg: var(--reold-auth-hover-bg, #f3f4f6);
    }
    .discord-connected {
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
  :global([data-theme="light"]) .discord-btn {
    --_bg: var(--reold-auth-bg, #fff);
    --_fg: var(--reold-auth-fg, #111827);
    --_border: var(--reold-auth-border, #d1d5db);
    --_hover-bg: var(--reold-auth-hover-bg, #f3f4f6);
  }
  :global([data-theme="light"]) .discord-connected {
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