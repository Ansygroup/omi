# Trust

Seven tiers, strict order: owner, staff, partner, family, friend, contact, stranger.
A tool call is allowed when `RANK[actorTier] <= RANK[minTier]` or an unexpired grant matches
subject + verb + scope exactly. Unknown grant windows expire immediately. A denied
agent-to-agent message produces one line to the owner, not a silent failure.

Grant syntax: "Sam can book us dinner this week".
