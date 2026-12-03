# Ask Pulse

Ask Pulse answers questions about your senders in plain language. On Overview, select **Ask Pulse** (or **Deeper insights**) in the summary at the top, then type a question, for example *which senders are missing on syslog?* or *watch the paloalto source*.

## What Ask Pulse can do

* **Answer questions about the data.** Ask about missing, late or silent senders, a Cribl source, a worker group, or a time range. Pulse answers from the current state of the fleet, and runs a read-only search when it needs more detail.
* **Propose changes.** Ask it to mute or unmute a sender, acknowledge a silence, set a threshold, start a maintenance window, watch a worker group's sources, or turn alerts on or off. Ask Pulse never makes a change by itself.

Each proposed change comes back as a plan. Read the plan, then approve it to apply it. Changes take effect the same way they do when you make them on a page. Read-only searches run without asking.

Ask Pulse uses names the way the app shows them. A sender with a display name appears under that name, with its received name in brackets when they differ.

## AI providers

Ask Pulse needs an AI provider. Choose it in *Settings → General*, in the **AI** section, under **Provider**:

| Provider | What it uses |
|---|---|
| **Cribl AI** (default) | The AI Settings of your Cribl organization. No separate key is needed, and the question goes through Cribl. |
| **Anthropic** | The Anthropic API, with a model you choose. |
| **OpenAI** | The OpenAI API, with a model you choose. |

Cribl AI is the default, so a new install works without any outside account. Choose Cribl AI if your organization's data must stay with Cribl.

### Using Anthropic or OpenAI

If you choose Anthropic or OpenAI, Pulse sends your question and a summary of the current state of the fleet to that provider. The request goes through the Cribl platform proxy to the provider's public API. Enter the provider's API key in the same **AI** section. Pulse stores it encrypted in the app's key-value store, and the proxy adds it to each request, so the key is never shown in the app again.

Pulse calls the Cribl Marketplace anonymously to check for app updates. Ask Pulse calls the AI provider you choose. Alerts go to the notification targets you set up. Nothing else leaves Cribl. See [Permissions and security](permissions.md) for the external endpoints the app declares.

## Tips for good questions

* Name the Cribl source or the worker group when you can, for example *which senders on syslog stopped?*
* Give a time range for history, for example *which senders were missing last week?*
* Ask for a change in one sentence, and check the plan before you approve it.
