# Health and Search runs

Open **Settings → Health** (`/settings/health`). The page only reads (GET requests). The one search it can start is the sender count over the last hour, described below.

## The Health tab

It shows when the checks last ran, with a **Check again** button, then the lane summaries and the checks table (see [Health check](health-check.md)). Setup keeps a one-line link to this tab.

The *Fleet size* check uses a count of the senders seen in the last hour. Pulse keeps that count for 1 hour. When you open the tab or choose **Check again**, Pulse uses the saved count if it is less than 1 hour old. If it is older, or there is none, Pulse runs a new one-hour count. The check says when the count was made. While a new count is running, or if it fails, the *Fleet size* row is not shown.

## Search runs

The **Search runs** table lists Pulse's scheduled searches with their start time, duration, CPU seconds, rows in and a verdict. Filter it with **Failed and slow** or **All**. A value Cribl does not report shows "—".

## The run Drawer

Choose a search in the table to open the Drawer. Its URL carries `?job=<id>`, so you can share it. When the last snapshot search failed, the **See why** fix on its health check (*Last … run* and *Newest heartbeat*) opens the same Drawer. The Drawer shows:

1. A **timeline** of the run.
2. The **findings** catalog entries that match: what went wrong, with quoted evidence, a "Follows from" tag when one finding causes another, and a fix button.
3. The **query** the run used, collapsed.

If Cribl refuses a read, the Drawer names the API path it could not read.

## Findings and what each fix means

Each finding matches a known signature, such as a run that hit its time limit, a failed daily count, or a search that was not deployed. A fix button does what its label says: for example **Deploy Search** redeploys the saved searches, and **Go to Overview** opens the page that shows the sender count. Nothing runs until you choose it. When no signature matches, the finding reads *Not recognised* and **Download for support** becomes the main button.

## Ask AI about this run

**Explain this run** sends a redacted summary of the run to the AI provider you set. Names of senders, hosts and addresses are replaced (redaction) before it leaves the app. You can ask follow-up questions. With an external provider and no saved key, the section shows a note instead.

## Download for support

**Download for support** saves `<id>.tar.gz`, the run's diagnostics without results. If it fails, open the run in Cribl Search and use the Cribl Search **Diagnostics → Exclude Results** option, then send that file.
