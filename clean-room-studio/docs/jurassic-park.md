# Jurassic Park storylines

[Three-chart PDF](../public/comparisons/jurassic-xkcd.pdf) · [Three-chart SVG](../public/comparisons/jurassic-xkcd.svg) · [Editable project](../examples/jurassic-park.json)

Select **xkcd** to open the English comparison sheet. On a narrow screen, choose **Compare with xkcd** from the project menu at the upper left. The original hand-lettered panel appears above the iStoryline authored layout and the StoryFlow automatic layout. The sheet shows the initial examples. Zooming, closing the sheet or downloading the PDF leaves your draft unchanged.

Start at the visitor center on the right. Both the original and the authored layout place the fleeing characters between two raptors. The automatic layout puts both raptors on the same side of the group. The horizontal spacing differs across the three charts, so compare the sequence of events.

## Work with the example

Choose **Open Jurassic Park** from the project menu. The authored layout opens by default. **Hold Compare** to see the automatic layout for the same story. Release it to restore the authored view. You can also open the automatic example separately from the project menu. The browser saves the main workspace and each example view separately. **Explore** and **Create** switch tool sets within the current project.

Select a label to edit its text or a character to change its appearance. In **History**, **Scene placement** controls the relative order and preferred heights of the groups. Disabling that edit leaves individual annotations in place. Hold **Compare** to see the baseline without annotations. After changing a layout you may need to move labels with fixed positions. Structural changes such as adding characters or changing group membership prompt you before clearing edits. You can undo them.

## Read the tracks

Time runs from left to right. Black lines represent people and red lines represent dinosaurs. A filled circle marks a death, a star marks an injury, and a hollow circle marks capture or escape. A dashed segment indicates time spent trapped. Lex and Tim share the **KIDS** track. Each of the three raptors has a separate numbered track. Nine human tracks and five dinosaur tracks make 14 in total.

| Scene | What to look for in the authored layout |
| --- | --- |
| Attack on the cars | The visitors’ lines cross the raptors’ tracks. Malcolm is injured and Gennaro’s line ends. Grant and the children move above the T. rex. |
| Jeep chase | Sattler and Muldoon join Malcolm as the T. rex approaches from above. Nedry encounters the Dilophosaurus at the bottom. |
| Shed and kitchen | Arnold dies at the maintenance shed. Raptor 3 is locked in and later escapes. The children pass between two raptors and lock Raptor 2 in the freezer. |
| Visitor center and departure | Two raptors approach the group from opposite sides. The T. rex plunges down and both raptor tracks end. The survivors regroup near the bottom. |

## Evidence and reconstruction choices

- Randall Munroe, [Movie Narrative Charts, xkcd #657](https://xkcd.com/657/) (2009). The sheet shows the Jurassic Park panel from the lower left at its original aspect ratio, with the original lettering. The panel is licensed for noncommercial use with attribution under [CC BY-NC 2.5](https://creativecommons.org/licenses/by-nc/2.5/). See the [artwork credit](../references/README.md).
- Liu et al., [StoryFlow, Figure 11](https://www.shixialiu.com/publications/storyflow/paper.pdf#page=7). The figure informed the choice of characters, scene order and comparison of automatic and hand-drawn layouts.
- Tang et al., [iStoryline, Figure 1 and Section 5](https://pure.rug.nl/ws/files/81367771/08440828.pdf#page=2). These informed the colors, event markers and the staging of the attack and escape. The [research notes](../Storyline-clean-room.md) include the papers and videos.

The published figures do not supply a full list of group memberships, timestamps or edits for every interval. The scene table approximates these from the figures and plot. Its 9 chapters contain 32 intervals and 171 interaction groups. Time runs from 0 to 1000 in relative narrative units. The lengths of the intervals serve readability. The numbering and movements of the raptors reflect an interpretation of the figures. Both layouts use a single location. Group membership expresses narrative connections. Crossing paths alone do not establish that two characters meet.

The automatic layout orders, aligns and compacts the tracks. The authored version adds group order and height preferences, along with 11 English event labels. The solver recalculates coordinates from spacing, alignment and user constraints. The renderer staggers simultaneous sharp turns and positions markers and inline names along the tracks. Both reconstructions are generated from data without tracing paths or embedding screenshots from the papers.

The local solver counted **31 crossings** in the automatic layout and **53** in the authored layout. Deliberate crossings help tell the story in the authored version. The time divisions and solver differ from those in the papers. These counts support comparison within this example only. The reconstruction aims to reproduce the narrative relationships, with no claim of pixel-level or numerical agreement with the papers.

## Rebuild the charts

Each row of the [scene table](../tools/jurassic.py) specifies a start time, an event name and the groups present. The number before a group gives the preferred row of its first track. The remaining letters identify its members. For example, `18aKGEc` puts Raptor 1, the children, Grant, Sattler and Raptor 3 in one group starting at preferred row 18.

After editing the table, regenerate the JSON and rebuild the frontend. Use **Reload example** in the project menu to replace an older browser draft with the new example.

```bash
python tools/jurassic.py
python -m pytest -q tests/test_jurassic.py
npm run build
```

Start the local server as described in the [README](../README.md). The browser test drives Chromium and downloads both SVGs. The figure script places them below the original panel. Export the PDF with Inkscape and the Liberation Sans font, then rebuild the frontend to serve the updated comparison.

```bash
python tests/jurassic_e2e.py
python tools/jurassic_figure.py
inkscape artifacts/jurassic-xkcd.svg --export-filename=public/comparisons/jurassic-xkcd.pdf
npm run build
```
