# Ask Signal: model comparison
Run on 2026-12-14 20:54. 11 questions per model, same facts for every model.

| Model | Right answers | AI wording used | Passed number check first try | Median time | Tokens per answer | Cost per answer |
|---|---|---|---|---|---|---|
| `qwen.qwen3-32b-v1:0` | 10/11 | 10/10 | 10/10 | 0.8 s | 563 | $0.00013 |
| `qwen.qwen3-coder-30b-a3b-v1:0` | 10/11 | 10/10 | 9/10 | 1.1 s | 663 | $0.00018 |
| `qwen.qwen3-next-80b-a3b` | 11/11 | 10/10 | 9/10 | 1.9 s | 631 | ? |
| `google.gemma-3-12b-it` | 9/11 | 10/10 | 10/10 | 1.4 s | 613 | $0.00008 |
| `google.gemma-3-27b-it` | 11/11 | 10/10 | 9/10 | 2.6 s | 679 | $0.00018 |
| `us.amazon.ergo-1.0` | 8/11 | 8/8 | 8/8 | 2.5 s | 847 | ? |

**Right answers**: the key numbers and the source record are in the answer, and the right query was used. **AI wording used**: the AI's text passed the number check (otherwise the calculated template answer is shown, which is still right). **Cost** uses the prices in `scripts/compare_models.py`.

## Answers

### `qwen.qwen3-32b-v1:0`

**✅ What caused the C01 downtime on Tuesday shift 1, and how long did we lose?**  
_ai, stop_event via rules, 1658 ms, number check attempts: 1_

> **The C01 downtime on Tuesday shift 1 was caused by a restricted coolant hose, and 42 minutes were lost.** The cell stopped on Tue 1 Sep, shift 1, from 10:08 to 10:50. The cooling fault occurred at 10:08, and the equipment was restored at 10:50. The root cause was confirmed as a restricted coolant hose, and the corrective action was to replace the hose and verify flow. The downtime resulted in 211 final-good units produced against a planned 240 units for the shift.

**✅ Why did C04 stop on Wednesday morning?**  
_ai, stop_event via rules, 712 ms, number check attempts: 1_

> **C04 stopped on Wednesday morning because of a material shortage caused by a missed replenishment route for C04-V2-M3.** The cell stopped from 08:10 to 08:38, resulting in 28 minutes of lost time. Although the warehouse had available inventory for C04-V2-M3, the material was not delivered to the line-side, leaving it 40 pieces short during the stoppage.

**✅ What happened at C07's gauge check on Thursday shift 2?**  
_ai, stop_event via rules, 834 ms, number check attempts: 1_

> **At C07's gauge check on Thursday shift 2, a quality hold occurred due to a failed start-of-shift measurement.** The DATUM_A measurement was 100.82 mm, exceeding the upper limit of 100.5 mm. This caused a stoppage from 14:00 to 14:18, during which 3 parts were placed on hold. The issue was traced to a shifted Datum A, and the fixture was adjusted, changing the offset from 0.82 mm to 0.08 mm at 14:15. A retest at 14:17 showed 100.08 mm, which passed, but the original failed result remains on record.

**✅ What stopped C05's laser robot on Friday?**  
_ai, stop_event via rules, 1117 ms, number check attempts: 1_

> **C05's laser robot stopped on Friday due to a contaminated protective window.** The fault occurred at 09:05 and caused a 25-minute stoppage, affecting equipment C05-R09. The issue was resolved by replacing the window and verifying the seam, with work order WO-23 recorded for the repair.
> The maintenance involved 0.4 hours of labour costing $15.00 and spare part SP006 costing $120. This stoppage contributed to a shortfall in C05's output for the shift, producing 306 units instead of the planned 330.

**❌ What were the top causes of downtime this week?**  
_ai, downtime_causes via rules, 1011 ms, number check attempts: 1_

> **The top causes of downtime this week were clamp faults, sensor faults, and wire feed faults.** Clamp faults caused 128 minutes of downtime from 13 stops, sensor faults caused 124 minutes from 10 stops, and wire feed faults caused 66 minutes from 8 stops. Together, these three causes accounted for 74% of the total downtime. Other causes had shorter durations and fewer stops, with the longest single stop being a 42-minute cooling fault on C01-R01 on Tuesday, 1 September at 10:08.

**✅ What was OEE for shift 2?**  
_ai, kpi_summary via rules, 774 ms, number check attempts: 1_

> **The OEE for shift 2 was 87.1%.** This is above the target of 85%. The OEE was calculated based on three factors: availability at 99.3%, performance at 89.6%, and quality (first-pass yield) at 97.9%. The lowest of these was performance, indicating that the cells ran slower than their ideal cycle times. Downtime during the shift totaled 165 minutes, spread across 15 cell stops.

**✅ What was the scrap rate for C05?**  
_ai, quality via rules, 681 ms, number check attempts: 1_

> **The scrap rate for C05 this week was 1.32%.** This means that out of 3,854 units started, 51 were scrapped. The target scrap rate is at most 1.0%, so C05 exceeded the target this week. The first-pass yield was 97.9%, and rework recovered 0.80% of the units started.

**✅ What is our MTTR?**  
_ai, maintenance via rules, 623 ms, number check attempts: 1_

> **Your MTTR this week is 11.7 minutes.** This is based on 33 breakdowns recorded, and it is within the target of at most 15 minutes. The longest repair time was 42 minutes for the breakdown on C01-R01.

**✅ How did the plant do on the 2nd of September?**  
_ai, kpi_summary via ai, 1386 ms, number check attempts: 1_

> **On the 2nd of September, the plant performed well with an OEE of 86.9%, which was above the target of 85%.** The availability was 98.8%, and the quality (first-pass yield) was 98.0%. However, the performance was 89.7%, the lowest of the three factors, indicating that the cells ran slower than their ideal cycle times. There was a total of 110 minutes of downtime across 8 cell stops.

**✅ Was anything wrong with the conveyor in C04 midweek?**  
_ai, stop_event via ai, 1167 ms, number check attempts: 1_

> **Nothing was wrong with the conveyor in C04 midweek.** The plant records show that there were no sensor fault stops for C04 on Wednesday, 2 September. This means the conveyor operated without any sensor-related issues on that day.

**✅ What was the electricity cost this week?**  
_no_data, unsupported via ai, 578 ms, number check attempts: None_

> **I can't answer that from the plant records I have.** Rather than guess, I'll say so.
> I can answer questions about OEE and its factors, downtime and its causes, specific stops (what happened, why, how it was fixed), scrap and first-pass yield, output against plan, repair times, and early warnings, for the whole plant, a cell, a day or a shift.

### `qwen.qwen3-coder-30b-a3b-v1:0`

**✅ What caused the C01 downtime on Tuesday shift 1, and how long did we lose?**  
_ai, stop_event via rules, 1901 ms, number check attempts: 1_

> **The C01 downtime on Tuesday shift 1 was caused by a restricted coolant hose, which triggered a cooling fault (SYN-F-COOLING_FAULT) at 10:08.** The cell was down from 10:08 to 10:50, losing 42 minutes of production time. The work order WO-6 was reported at 10:08, with technician TECH1 responding at 10:10 and restoring the equipment by 10:50.
> **The root cause was confirmed as a restricted coolant hose, requiring replacement and flow verification.** A spare part SP001 (1 piece) costing $45 was issued, along with 0.7 hours of maintenance labor at $25.20. The early warning system had already detected abnormal readings at 08:01, when coolant flow dropped from 5.0 L/min to 2.2 L/min and motor temperature rose from 64.0°C to 78.0°C.
> **Production was affected during that shift, with 211 final-good units produced against a plan of 240, and 42 stop minutes recorded in the hourly ledger.** Finished goods stock for C01's products stood at 436 units each for both C01-V1 and C01-V2 by day end.

**✅ Why did C04 stop on Wednesday morning?**  
_ai, stop_event via rules, 944 ms, number check attempts: 1_

> **C04 stopped on Wednesday morning because of a material shortage of C04-V2-M3 parts.**
> The cell was shut down from 08:10 to 08:38 due to a line-side shortage of 40 pieces of C04-V2-M3, which is a critical component for the welding process. The root cause was recorded as a replenishment route being missed, even though the warehouse had sufficient inventory available. This means the parts were stored properly in the warehouse but weren't delivered to the production line on time.
> The stoppage resulted in 28 minutes of lost production time, which directly impacted the shift's output. While the cell was supposed to produce 307 units, it only completed 280 final-good units during that shift. The finished-goods stock showed 483 units of C04-V1 and 473 units of C04-V2 at the end of the day, indicating the shortage affected the production flow but didn't create a long-term inventory issue.

**✅ What happened at C07's gauge check on Thursday shift 2?**  
_ai, stop_event via rules, 1071 ms, number check attempts: 1_

> **At C07's gauge check on Thursday shift 2, the start-of-shift measurement failed because DATUM_A was measured at 100.82 mm, exceeding the upper limit of 100.5 mm.**
> Three parts were placed on hold as a result, since they were part of the shift-start check sample that needed locator adjustment and retest. The equipment involved was the C07-FIXTURE, and the issue was traced to tooling repair needed for FIX-C07 where Datum A had shifted.
> The fixture adjustment was completed by changing the DATUM_A offset from 0.82 mm to 0.08 mm at 14:15, followed by a retest at 14:17 that showed a pass result of 100.08 mm. The cell was stopped for 18 minutes total during this process, and the shift produced 366 final-good units against a plan of 382.

**✅ What stopped C05's laser robot on Friday?**  
_ai, stop_event via rules, 1396 ms, number check attempts: 1_

> **The laser robot on cell C05 stopped due to a contaminated protective window on Friday, September 4th, during shift 1.**
> The stop occurred at 09:05 when a machine fault SYN-F-LASER_OPTICS was recorded, specifically identifying the contaminated protective window as the confirmed cause. The work order WO-23 was reported immediately at 09:05, with technician TECH1 responding at 09:07 and completing the repair by 09:30, restoring the equipment after 25 minutes.
> The corrective action involved replacing the contaminated window and verifying the seam quality, with one spare part SP006 costing $120 and 0.4 hours of maintenance labor at $15.00. This stop resulted in 25 minutes of lost production time for the shift that produced 306 final-good units against a planned 330 units.

**❌ What were the top causes of downtime this week?**  
_ai, downtime_causes via rules, 743 ms, number check attempts: 1_

> **The top three causes of downtime this week were clamp fault, sensor fault, and wire feed fault.**
> Clamp fault was the most frequent issue, causing 128 minutes of downtime across 13 stops. Sensor fault followed closely with 124 minutes of downtime from 10 stops. Wire feed fault accounted for 66 minutes of downtime across 8 stops. These three causes together made up 74% of all the plant's downtime this week.
> The remaining causes included cooling fault, material shortage, laser optics fault, and quality hold, each contributing smaller amounts of downtime. The longest single stop was 42 minutes due to a cooling fault on machine C01-R01 on Tuesday at 10:08.

**✅ What was OEE for shift 2?**  
_ai, kpi_summary via rules, 766 ms, number check attempts: 1_

> **The OEE for shift 2 was 87.1%.**
> This met the target of 85% set for the plant. The overall OEE was composed of three main factors: availability at 99.3%, performance at 89.6%, and quality (first-pass yield) at 97.9%.
> Performance was the lowest of these three factors at 89.6%, indicating that the cells were running slower than their ideal cycle times, which impacted the overall efficiency.

**✅ What was the scrap rate for C05?**  
_ai, quality via rules, 1633 ms, number check attempts: 2_

> **The scrap rate for C05 this week was 1.32%.**
> This means out of 3,854 units that were started, 51 had to be scrapped. The target scrap rate is at most 1.0%, so this week's rate of 1.32% exceeded the target.
> The first-pass yield was 97.9%, which indicates that 97.9% of units passed quality checks on their first attempt. An additional 0.80% of units were recovered through rework.

**✅ What is our MTTR?**  
_ai, maintenance via rules, 811 ms, number check attempts: 1_

> **The plant's MTTR this week was 11.7 minutes across 33 breakdowns.**
> This meets the target of at most 15 minutes per breakdown. The average repair time of 11.7 minutes is well within the acceptable limit, indicating good maintenance performance this week.
> The longest individual repair took 42 minutes on C01-R01, which is longer than the weekly average but still represents a single exceptional case among the 33 total breakdowns.

**✅ How did the plant do on the 2nd of September?**  
_ai, kpi_summary via ai, 2350 ms, number check attempts: 1_

> **The plant performed well on Wednesday, September 2nd, achieving an OEE of 86.9% which exceeded the 85% target.**
> The strong performance came primarily from high availability at 98.8% and excellent quality with a first-pass yield of 98.0%. However, performance was the lowest of the three OEE components at 89.7%, indicating that production cells were running slower than their ideal cycle times.
> Despite the performance shortfall, the plant maintained good overall efficiency with only 110 minutes of downtime across 8 cell stops on that day.

**✅ Was anything wrong with the conveyor in C04 midweek?**  
_ai, stop_event via ai, 1487 ms, number check attempts: 1_

> **Yes, there was an issue with the conveyor in C04 midweek.**
> The conveyor system in cell C04 experienced a stoppage on Wednesday, September 2nd during shift 1, lasting from 08:10 to 08:38, which equals 28 minutes. The recorded reason for this stoppage was a material shortage specifically related to C04-V2-M3 components.
> The root cause was a line-side shortage of 40 pieces of C04-V2-M3 from 08:10 to 08:38, which occurred because the replenishment route had been missed despite adequate warehouse inventory being available. This material shortage directly caused the conveyor to halt operations for the full 28-minute period.

**✅ What was the electricity cost this week?**  
_no_data, unsupported via ai, 536 ms, number check attempts: None_

> **I can't answer that from the plant records I have.** Rather than guess, I'll say so.
> I can answer questions about OEE and its factors, downtime and its causes, specific stops (what happened, why, how it was fixed), scrap and first-pass yield, output against plan, repair times, and early warnings, for the whole plant, a cell, a day or a shift.

### `qwen.qwen3-next-80b-a3b`

**✅ What caused the C01 downtime on Tuesday shift 1, and how long did we lose?**  
_ai, stop_event via rules, 1934 ms, number check attempts: 1_

> **The downtime on C01 during Tuesday shift 1 was caused by a restricted coolant hose on equipment C01-R01, which triggered a SYN-F-COOLING_FAULT at 10:08.** The cell was offline for 42 minutes, from 10:08 to 10:50, as recorded in the stop time and confirmed by the work order timeline.
> The early warning system detected coolant flow dropping from 5.0 L/min to 2.2 L/min and motor temperature rising from 64.0 °C to 78.0 °C starting at 08:01, 127 minutes before the stop, but no action was taken before the fault occurred. The hose was replaced using spare part SP001, and maintenance labor of 0.7 hours was logged to restore operation.

**✅ Why did C04 stop on Wednesday morning?**  
_ai, stop_event via rules, 2169 ms, number check attempts: 1_

> **C04 stopped on Wednesday morning due to a material shortage of C04-V2-M3.** The line-side inventory was 40 pieces short between 08:10 and 08:38, which caused the 28-minute stoppage. The root cause was a missed replenishment route, even though warehouse inventory was available that day.
> The warehouse had sufficient stock—opening at 10,738 pcs and closing at 11,166 pcs—confirming the issue was not a lack of material in storage but a failure in delivery to the line. The stoppage directly impacted output, reducing it from 307 planned units to 280 finished units for the shift.

**✅ What happened at C07's gauge check on Thursday shift 2?**  
_ai, stop_event via rules, 1576 ms, number check attempts: 1_

> **C07's gauge check on Thursday shift 2 failed at 14:00 because DATUM_A measured 100.82 mm, exceeding the upper limit of 100.5 mm.** This triggered a quality hold, stopping the cell from 14:00 to 14:18, with 3 parts placed on hold. The fixture was adjusted at 14:15, changing the DATUM_A offset from 0.82 mm to 0.08 mm, and a retest at 14:17 passed with a measurement of 100.08 mm. The original failed result remains on record alongside the passing retest.

**✅ What stopped C05's laser robot on Friday?**  
_ai, stop_event via rules, 1851 ms, number check attempts: 1_

> **C05's laser robot stopped on Friday due to a contaminated protective window.** The fault, recorded as SYN-F-LASER_OPTICS, triggered the stoppage at 09:05, and the issue was confirmed as dirt on the protective window.
> A work order was logged at 09:05, and technician TECH1 replaced the window by 09:30, restoring the robot after 25 minutes of downtime. The corrective action included replacing the window (spare part SP006) and verifying the seam, with no further issues reported.

**✅ What were the top causes of downtime this week?**  
_ai, downtime_causes via rules, 3479 ms, number check attempts: 2_

> **The top causes of downtime this week were clamp fault, sensor fault, and wire feed fault.** Clamp fault caused 128 minutes of downtime across 13 stops, sensor fault caused 124 minutes across 10 stops, and wire feed fault caused 66 minutes across 8 stops. Together, these three causes accounted for 74% of the total 431 minutes of downtime.

**✅ What was OEE for shift 2?**  
_ai, kpi_summary via rules, 1027 ms, number check attempts: 1_

> **The OEE for shift 2 was 87.1%.** This was driven by availability of 99.3%, performance of 89.6%, and quality of 97.9%, with performance being the lowest factor due to cells running slower than ideal cycle times. The shift experienced 165 minutes of downtime across 15 cell stops.

**✅ What was the scrap rate for C05?**  
_ai, quality via rules, 832 ms, number check attempts: 1_

> **The scrap rate for C05 this week was 1.32%.** This was based on 51 scrapped units out of 3,854 units started, which exceeded the target of at most 1.0%.

**✅ What is our MTTR?**  
_ai, maintenance via rules, 1152 ms, number check attempts: 1_

> **The MTTR for the plant this week is 11.7 minutes across 33 breakdowns.** This is below the target of 15 minutes. The longest single repair took 42 minutes on C01-R01.

**✅ How did the plant do on the 2nd of September?**  
_ai, kpi_summary via ai, 2113 ms, number check attempts: 1_

> **The plant exceeded its OEE target on September 2nd, achieving 86.9% against a target of 85%.** Availability was high at 98.8% and quality at 98.0%, but performance at 89.7% was the lowest factor, indicating the cells ran slower than their ideal cycle times. Downtime totaled 110 minutes across 8 separate cell stops.

**✅ Was anything wrong with the conveyor in C04 midweek?**  
_ai, stop_event via ai, 3167 ms, number check attempts: 1_

> **Yes, the conveyor in C04 had an issue midweek.** It stopped from 08:10 to 08:38 on Wed 2 Sep, resulting in 28 minutes of lost time, which matches the recorded stop duration in the hourly ledger. The stop was directly linked to the C04-CONVEYOR equipment.
> The root cause was a line-side shortage of C04-V2-M3, with 40 pieces missing during the same period. This shortage occurred because the replenishment route was missed, even though warehouse inventory was available—opening at 10,738 pcs and closing at 11,166 pcs that day. The conveyor stop was not due to equipment failure but to material supply disruption.

**✅ What was the electricity cost this week?**  
_no_data, unsupported via ai, 502 ms, number check attempts: None_

> **I can't answer that from the plant records I have.** Rather than guess, I'll say so.
> I can answer questions about OEE and its factors, downtime and its causes, specific stops (what happened, why, how it was fixed), scrap and first-pass yield, output against plan, repair times, and early warnings, for the whole plant, a cell, a day or a shift.

### `google.gemma-3-12b-it`

**✅ What caused the C01 downtime on Tuesday shift 1, and how long did we lose?**  
_ai, stop_event via rules, 1588 ms, number check attempts: 1_

> **The C01 downtime on Tuesday, September 1st, shift 1, was caused by a restricted coolant hose.** The machine fault was SYN-F-COOLING_FAULT, and the confirmed cause was a restricted coolant hose.
> **The downtime lasted 42 minutes**, from 10:08 to 10:50. A work order, WO-6, was reported at 10:08, and technician TECH1 responded at 10:10.
> **Coolant flow decreased from 5.0 L/min to 2.2 L/min** between 08:01 and 10:01, and motor temperature increased from 64.0 °C to 78.0 °C during that time.

**❌ Why did C04 stop on Wednesday morning?**  
_ai, stop_event via rules, 1493 ms, number check attempts: 1_

> **C04 stopped on Wednesday morning because of a material shortage.** The cell was stopped from 08:10 to 08:38.
> The shortage was of C04-V2-M3, with 40 pieces missing at the line-side. The reason for this shortage was that the replenishment route was missed, even though the warehouse inventory was available.
> The warehouse stock of C04-V2-M3 opened with 10,738 pieces and closed with 11,166 pieces that day.

**✅ What happened at C07's gauge check on Thursday shift 2?**  
_ai, stop_event via rules, 1693 ms, number check attempts: 1_

> **C07 stopped on Thursday, September 3rd, shift 2, from 14:00 to 14:18 due to a quality hold.** The start-of-shift gauge check at 14:00 failed when DATUM_A measured 100.82 mm, exceeding the upper limit of 100.5 mm. Three parts were placed on hold.
> The issue was traced to a shifted Datum A, requiring adjustment of the locator and torque fasteners on the FIX-C07 tooling. The fixture adjustment was completed at 14:15, changing the offset from 0.82 mm to 0.08 mm.
> A retest at 14:17 showed a measurement of 100.08 mm, resulting in a PASS. That shift, C07 produced 366 final-good units, below the planned 382, with 18 stop minutes recorded.

**❌ What stopped C05's laser robot on Friday?**  
_ai, stop_event via rules, 1208 ms, number check attempts: 1_

> **C05's laser robot stopped on Friday, 4 September, from 09:05 to 09:30.** The stop reason was a laser optics fault.
> The machine fault was a contaminated protective window. A work order, WO-23, was reported at 09:05, and a technician, TECH1, responded at 09:07. The equipment was restored at 09:30.
> The corrective action taken was to replace the window and verify the seam. A spare part, SP006, was issued, costing $120.

**✅ What were the top causes of downtime this week?**  
_ai, downtime_causes via rules, 1429 ms, number check attempts: 1_

> **The top causes of downtime this week were clamp fault, sensor fault, and wire feed fault.** Clamp fault accounted for 128 minutes from 13 stops, sensor fault for 124 minutes from 10 stops, and wire feed fault for 66 minutes from 8 stops.
> These top 3 causes account for 74% of the total downtime of 431 minutes across 35 cell stops. The remaining downtime was due to cooling fault, material shortage, laser optics fault, and quality hold.
> The longest single stop this week was 42 minutes, caused by a cooling fault on C01-R01 (C01) on Tue 1 Sep at 10:08. There were 913 machine alerts during this same period.

**✅ What was OEE for shift 2?**  
_ai, kpi_summary via rules, 961 ms, number check attempts: 1_

> **OEE for shift 2 this week was 87.1%.** The target for shift 2 was 85%.
> Availability was 99.3%, quality (first-pass yield) was 97.9%, and performance was 89.6%. Performance was the lowest of the three factors.
> There was 165 min of downtime across 15 cell stops.

**✅ What was the scrap rate for C05?**  
_ai, quality via rules, 928 ms, number check attempts: 1_

> **The scrap rate for C05 this week was 1.32%.** This is based on 51 scrapped units out of 3,854 units started.
> The target scrap rate for C05 was at most 1.0%. The first-pass yield was 97.9%, and rework recovered 0.80% of units started.

**✅ What is our MTTR?**  
_ai, maintenance via rules, 984 ms, number check attempts: 1_

> **The Mean Time To Restore (MTTR) for the plant this week is 11.7 min.** This was calculated across 33 breakdowns.
> The target MTTR is at most 15 min. The Mean Time Between Breakdowns (MTBF) was 23.2 h of run time.
> The longest repair this week was 42 min on C01-R01.

**✅ How did the plant do on the 2nd of September?**  
_ai, kpi_summary via ai, 1675 ms, number check attempts: 1_

> **On Wednesday, September 2nd, the plant's OEE was 86.9%.** This exceeded the target of 85%.
> Availability was 98.8%, quality (first-pass yield) was 98.0%, and performance was 89.7%. The lowest of these three factors was performance.
> There was a total downtime of 110 minutes due to 8 cell stops.

**✅ Was anything wrong with the conveyor in C04 midweek?**  
_ai, stop_event via ai, 1795 ms, number check attempts: 1_

> **Yes, the conveyor in C04 experienced a stop on Wednesday, September 2nd.** The conveyor stopped from 08:10 to 08:38.
> The stop reason was a material shortage, specifically a line-side shortage of 40 pieces of C04-V2-M3. The cause of this shortage was a missed replenishment route, although warehouse inventory was available.
> The conveyor stop resulted in 28 minutes of lost cell time during shift 1.

**✅ What was the electricity cost this week?**  
_no_data, unsupported via ai, 1162 ms, number check attempts: None_

> **I can't answer that from the plant records I have.** Rather than guess, I'll say so.
> I can answer questions about OEE and its factors, downtime and its causes, specific stops (what happened, why, how it was fixed), scrap and first-pass yield, output against plan, repair times, and early warnings, for the whole plant, a cell, a day or a shift.

### `google.gemma-3-27b-it`

**✅ What caused the C01 downtime on Tuesday shift 1, and how long did we lose?**  
_ai, stop_event via rules, 3781 ms, number check attempts: 1_

> **The C01 downtime on Tuesday shift 1 was caused by a restricted coolant hose.** The machine fault was SYN-F-COOLING_FAULT, and the confirmed cause was a restricted coolant hose.
> The cell stopped from 10:08 to 10:50 on Tue 1 Sep, shift 1, resulting in a time loss of 42 min. Technician TECH1 responded at 10:10 after work order WO-6 was reported at 10:08, and the equipment was restored at 10:50.
> Readings from C01-R01 first left the normal range at 08:01, 127 min before the stop occurred. Coolant flow went from 5.0 L/min to 2.2 L/min, and motor temperature increased from 64.0 °C to 78.0 °C.

**✅ Why did C04 stop on Wednesday morning?**  
_ai, stop_event via rules, 2858 ms, number check attempts: 1_

> **Cell C04 stopped due to a material shortage.** The records show C04 was stopped from 08:10 to 08:38 on Wed 2 Sep, shift 1, with a total time loss of 28 min, and the stop reason was recorded as a material shortage.
> Specifically, there was a line-side shortage of C04-V2-M3, with 40 pieces missing from 08:10 to 08:38. The cause of this shortage was a missed replenishment route, even though the warehouse had inventory available.
> The records indicate C04 produced 280 final-good units during that shift, which was 28 units short of the planned 307.

**✅ What happened at C07's gauge check on Thursday shift 2?**  
_ai, stop_event via rules, 2945 ms, number check attempts: 1_

> **At the start of shift 2 on Thursday, September 3rd, the gauge check at C07 failed.** DATUM_A measured 100.82 mm, which is over the upper limit of 100.5 mm. This resulted in 3 parts being placed on hold.
> The issue was a shift in Datum A, and the action taken was to adjust the locator and torque fasteners on the C07-FIXTURE. The offset was changed from 0.82 mm to 0.08 mm at 14:15.
> A retest at 14:17 showed a measurement of 100.08 mm and passed, though the original failed result remains on record alongside it. The cell was stopped from 14:00 to 14:18, resulting in 18 minutes of lost cell time due to a quality hold.

**✅ What stopped C05's laser robot on Friday?**  
_ai, stop_event via rules, 2637 ms, number check attempts: 1_

> **A contaminated protective window stopped C05's laser robot.** The machine fault SYN-F-LASER_OPTICS was triggered at 09:05 on Fri 4 Sep, shift 1, due to this contamination.
> The records show C05 stopped from 09:05 to 09:30, resulting in 25 minutes of lost cell time. Work order WO-23 was reported at 09:05, and the equipment was restored at 09:30.
> The confirmed cause was a contaminated protective window, and the corrective action was to replace the window and verify the seam.

**✅ What were the top causes of downtime this week?**  
_ai, downtime_causes via rules, 2379 ms, number check attempts: 1_

> **The top three causes of downtime this week were clamp fault, sensor fault, and wire feed fault.** Clamp fault accounted for 128 min from 13 stops, sensor fault for 124 min from 10 stops, and wire feed fault for 66 min from 8 stops.
> These three causes together account for 74% of the total downtime this week. The plant experienced 431 min of downtime across 35 cell stops.
> The longest single stop this week was 42 min, due to a cooling fault on Tue 1 Sep at 10:08.

**✅ What was OEE for shift 2?**  
_ai, kpi_summary via rules, 1782 ms, number check attempts: 1_

> **OEE for shift 2 was 87.1%.** The target OEE was 85%.
> Availability was 99.3%, performance was 89.6%, and quality, measured as first-pass yield, was 97.9%.
> Performance was the lowest of these three factors at 89.6%, indicating the cells ran slower than their ideal cycle times. There was 165 min of downtime across 15 cell stops during shift 2.

**✅ What was the scrap rate for C05?**  
_ai, quality via rules, 1463 ms, number check attempts: 1_

> **The scrap rate for C05 this week was 1.32%**. This was based on 51 scrapped units out of 3,854 units started. 
The target scrap rate is at most 1.0%.
The first-pass yield was 97.9% and rework recovered 0.80% of units started.

**✅ What is our MTTR?**  
_ai, maintenance via rules, 1333 ms, number check attempts: 1_

> **The MTTR for the plant this week is 11.7 min** across 33 breakdowns. 
The target MTTR is at most 15 min.
The longest single repair took 42 min, and occurred on C01-R01.

**✅ How did the plant do on the 2nd of September?**  
_ai, kpi_summary via ai, 4266 ms, number check attempts: 1_

> **On Wednesday, September 2nd, the plant achieved an Overall Equipment Effectiveness (OEE) of 86.9%**, exceeding the target of 85%.
> Availability was 98.8%, performance was 89.7%, and quality, measured as first-pass yield, was 98.0%. The lowest of these three factors was performance at 89.7%, indicating the cells operated slower than their ideal cycle times.
> There was 110 minutes of downtime due to 8 cell stops on September 2nd.

**✅ Was anything wrong with the conveyor in C04 midweek?**  
_ai, stop_event via ai, 5882 ms, number check attempts: 2_

> **Yes, the conveyor in C04 stopped on Wed 2 Sep, shift 1, from 08:10 to 08:38.** This stop lasted 28 min and the recorded reason was a material shortage, specifically affecting equipment C04-CONVEYOR.
> There was a line-side shortage of C04-V2-M3, with 40 pcs missing from 08:10 to 08:38 because a replenishment route was missed, even though the warehouse had inventory available.
> C04 produced 280 final-good units that shift, against a plan of 307, and the hourly ledger also recorded 28 stop minutes.

**✅ What was the electricity cost this week?**  
_no_data, unsupported via ai, 823 ms, number check attempts: None_

> **I can't answer that from the plant records I have.** Rather than guess, I'll say so.
> I can answer questions about OEE and its factors, downtime and its causes, specific stops (what happened, why, how it was fixed), scrap and first-pass yield, output against plan, repair times, and early warnings, for the whole plant, a cell, a day or a shift.

### `us.amazon.ergo-1.0`

**✅ What caused the C01 downtime on Tuesday shift 1, and how long did we lose?**  
_ai, stop_event via rules, 2500 ms, number check attempts: 1_

> **A restricted coolant hose caused the cooling fault, and C01 lost 42 minutes on Tue 1 Sep, shift 1.** The cell stopped at 10:08 and was restored at 10:50. The confirmed corrective action was to replace the hose and verify flow.

**✅ Why did C04 stop on Wednesday morning?**  
_ai, stop_event via rules, 3051 ms, number check attempts: 1_

> **C04 stopped because a missed replenishment route caused a line-side shortage of C04-V2-M3, even though warehouse inventory was available.**
> The cell was 40 pcs short at LINE_SIDE from 08:10 to 08:38 on Wed 2 Sep. C04-CONVEYOR stopped for 28 min during shift 1, with the stop recorded as material shortage. C04 produced 280 final-good units that shift against 307 planned.

**❌ What happened at C07's gauge check on Thursday shift 2?**  
_ai, stop_event via rules, 3154 ms, number check attempts: 1_

> **C07 failed its start-of-shift gauge check on Thu 3 Sep, shift 2,

**✅ What stopped C05's laser robot on Friday?**  
_ai, stop_event via rules, 2463 ms, number check attempts: 1_

> **C05’s laser robot was stopped by a laser optics fault caused by a contaminated protective window.** The fault on C05-R09 occurred at 09:05 on Fri 4 Sep, shift 1, and the equipment was restored at 09:30, with 25 min lost.
> The confirmed corrective action was to replace the window and verify the seam.

**✅ What were the top causes of downtime this week?**  
_ai, downtime_causes via rules, 2775 ms, number check attempts: 1_

> **The top causes of downtime this week were clamp fault, sensor fault and wire feed fault.** Clamp fault led with 128 min from 13 stops, followed by sensor fault with 124 min from 10 stops, and wire feed fault with 66 min from 8 stops.
> Together, the top 3 causes accounted for 74% of the plant’s 431 min of downtime across 35 cell stops.

**✅ What was OEE for shift 2?**  
_ai, kpi_summary via rules, 2227 ms, number check attempts: 1_

> **OEE for shift 2 this week was 87.1%, above the 85% target.**
> Availability was 99.3%, performance was 89.6%, and quality (first-pass yield) was 97.9%. Performance was the lowest factor, meaning the cells ran slower than their ideal cycle times.

**✅ What was the scrap rate for C05?**  
_ai, quality via rules, 1706 ms, number check attempts: 1_

> **C05’s scrap rate this week was 1.32%**, with 51 units scrapped out of 3,854 started. This exceeded the target of at most 1.0%.

**✅ What is our MTTR?**  
_ai, maintenance via rules, 2753 ms, number check attempts: 1_

> **Your MTTR is 11.7 min this week**, across 33 breakdowns. That meets the target of at most 15 min.

**❌ How did the plant do on the 2nd of September?**  
_no_data, unsupported via ai, 1715 ms, number check attempts: None_

> **I can't answer that from the plant records I have.** Rather than guess, I'll say so.
> I can answer questions about OEE and its factors, downtime and its causes, specific stops (what happened, why, how it was fixed), scrap and first-pass yield, output against plan, repair times, and early warnings, for the whole plant, a cell, a day or a shift.

**❌ Was anything wrong with the conveyor in C04 midweek?**  
_no_data, unsupported via ai, 1800 ms, number check attempts: None_

> **I can't answer that from the plant records I have.** Rather than guess, I'll say so.
> I can answer questions about OEE and its factors, downtime and its causes, specific stops (what happened, why, how it was fixed), scrap and first-pass yield, output against plan, repair times, and early warnings, for the whole plant, a cell, a day or a shift.

**✅ What was the electricity cost this week?**  
_no_data, unsupported via ai, 1529 ms, number check attempts: None_

> **I can't answer that from the plant records I have.** Rather than guess, I'll say so.
> I can answer questions about OEE and its factors, downtime and its causes, specific stops (what happened, why, how it was fixed), scrap and first-pass yield, output against plan, repair times, and early warnings, for the whole plant, a cell, a day or a shift.
