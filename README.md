# Draw archive

This project keeps a reproducible record of five simulated groups per draw for three separate historical series. It is a statistical demonstration. It does not place bets and does not improve the odds of a fair draw.

The first evening check is scheduled for 21:31 Hong Kong time (UTC+8). Follow-up checks are set for 21:36, 21:41, 21:51, 22:01 and 22:15. Existing checks at 04:17, 08:17, 12:17, 17:17, 22:17 and 23:17 remain active. The intended generation time is as soon as the previous draw is available. A conservative cutoff of 19:00 local time on the expected date prevents late reconstruction from being classified as a pre-draw forecast. Schedules are estimates and jobs can run late. A missing draw is never silently filled. The job writes only when an archive or result changes.

A read-only job checks the three public result cards on the [Baodian homepage](https://6fr12149966.49966gd.app:8445/ok.html) and can use its [linked second homepage](https://yybbgg49966.49966gg.app:8446/ok.html#49966) when a default hosting page or a network error is returned. Neither a default page nor a verification page counts as draw data. Only validated numeric fields are passed to the archive job. Hong Kong requires a dated result from an independent source. Macau series are unofficial and are kept separate. A Macau card alone is accepted only after two matching page loads, the local draw time, continuous issue and date checks, and agreement with the next announced date. A conflict blocks just the affected region. Original feeds remain available during outages. Manual runs and status are available in the Actions tab. Check the job summary to see whether the page returned all three cards.

The initial data files and subsequent public draw updates are sorted by date. For each target the script stores a commitment to the 35 bytes of five groups, plus an RSA-OAEP encrypted copy. Each group consists of six sorted main numbers followed by one special number. On receipt of the result the job regenerates the groups from the original prefix, checks the commitment and separately scores exact matches among the six main numbers and the special number. A different commitment stops grading. Neither the app unlock password nor the archive decryption key is part of this repository. Since the model and public inputs are open, anyone can also calculate the same selections. Encryption protects the stored file and does not make the underlying computation secret.

## Separate comparisons

The five replacement specials in special29.js keep the original six main numbers in each group. The methods use ten-draw recency, differences between two halves of a thirty-draw window, all-history counts and absences, calendar attributes and a seeded control. The independent joint29.js model starts with ten completed draws. It updates main and special frequencies, four kinds of successive-draw counts and main-special co-occurrences as each further draw becomes known.

An optional encrypted study entry carries the five replacement specials followed by the seven independent joint numbers. Its own timestamp and digest are bound to the original commitment. A pending original may be supplemented before the cutoff without changing its stamp or contents. No study is added retrospectively to a completed draw. The six pairs of hit counts remain separate from the five original scores. Browser-only personal records never enter this dataset.

## Data attribution

数据来源：彩友圈 https://cyq369.top 。已对日期、期号和字段做标准化，正码排序，特别号独立保存。

Historical draw data adapted from [marksixdata / marksix-draws-dataset](https://github.com/marksixdata/marksix-draws-dataset) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Fields were selected, period labels normalized and the six main numbers sorted. The Hong Kong series may include published results cross-checked against [HK Draw Note](https://hkdrawnote.com/history/) and [HK Mark 6 results](https://www.hkmark6.net/history/). The Macau series is an unofficial dataset only. The project is independent of the data providers.
## Independent Macau histories

The existing mo9 series follows the public marksixdata archive. The separate moOld series uses the Old Macau history in the 654lh archive, checked against the oldmacau_lhc notice series on macajuc.com. Both are unofficial labels. Dates and issue numbers can coincide. Neither series is a fallback for the other. The original Macau snapshots remain on mo9.
