---
title: Your first project
description: "A step-by-step tutorial for turning a TEI document into a web page, a PDF and an e-book with OPM Studio, the browser-based editor for the Open Processing Model."
---

# Your first project

This tutorial shows how to turn an XML document into a web page, a PDF and an e-book, directly in your browser. It takes about ten minutes. You do not need to install anything, and you do not need to know any programming language: the rules for how each element should look are written in an XML document, called an ODD.

The examples use TEI. OPM Studio works the same way for DocBook and JATS, and provides ready-made rules for all three; for any other XML format, you write the rules yourself.

::: tip Prefer to try it right away?
OPM Studio has a guided version of steps 2 to 4: on the project page, click **Try it hands-on**. It creates a project for you and tells you what to do next, while you do the work in the studio.
:::

By the end you will have:

1. a small project with an XML document in it (in your browser, no documents leave it)
2. an HTML version of that document
3. your custom rule to change the way the output looks
4. a copy of the project on your own computer

## Before you start

All you need is a recent web browser. Chrome, Edge, Firefox and Safari all work.

Open [OPM Studio](https://studio.e-editiones.org/). The very first visit downloads the processing environment, which may take a minute. Later visits load from the browser's cache and are much faster, even without an internet connection.

## 1. Create a project

A project is simply a folder which holds everything that is needed: your XML documents, the ODD with your rendering rules, and the templates which assemble the output. OPM Studio keeps it in your browser.

On the project page, under **Start a project**, type `my-edition` into the field **Project name**. Further down, under **Create a new project**, make sure the **TEI** card is selected, and click **Create project**. Leave the profiles unselected for now.

<img src="/screenshots/start.webp" alt="The project page of OPM Studio" width="640" loading="lazy">

OPM Studio creates the project and opens it. On the left you see its files:

| Path | What it is for |
| --- | --- |
| `data/` | your XML documents. There is already a small `sample.xml` in it. |
| `odd/custom.odd` | your rendering rules. It starts out empty and inherits sensible defaults for all common TEI elements. `custom.css` beside it is the ODD's own stylesheet. |
| `templates/` | the page layout and stylesheet wrapped around your text |
| `opm.toml` | the project settings |
| `extensions/` | a place for your own XPath functions, written in Python. You can ignore it for now. |

If you have worked with the command-line `opm` tool before: this is exactly the folder `opm init my-edition --vocabulary tei` would create.

## 2. Look at the result

The sample document is already open in the middle, and the output pane on the right shows it transformed into a web page: two letters about a rather unsettling manuscript. Some of the words are marked up, and you can already see the effect in the output. A deletion (`<del>`) is struck through, and the abbreviation `Dr.` has been replaced by its expansion, because the default rules say so. The names of persons and places are marked up as well, but look just like the surrounding text.

![The sample document in the editor, with its output on the right](/screenshots/sample.webp)

The buttons at the top of the output pane select the output format. Click **print** to see the same text laid out for printing, then **typst** to get a PDF. The first time you use *typst*, OPM Studio downloads the PDF compiler, so give it a moment. Click **web** to come back.

## 3. Edit the document

The person who owned the manuscript has been forgotten: in the second letter, the name Helene Moser is not marked up yet. Let us change that.

1. In `sample.xml`, find the name in the second letter and select both words with the mouse.
2. Right-click the selection and choose **Surround with element…**.
3. Below the text, type `persName` and press <kbd>Enter</kbd>.

The passage now reads:

```xml
The book belonged to <persName>Helene Moser</persName>, who copied it by candlelight
```

You do not have to save: a moment after each change, the output on the right is updated. It still looks the same, since nothing tells OPM Studio yet that names should stand out.

![The edited sample: the name is marked up, but not styled in the output yet](/screenshots/editor.webp)

## 4. Change how something looks

Suppose you want person names to appear in italics and in dark red.

The quickest way to the rule responsible is through the document itself. Make sure **web** is selected above the output, then right-click the word `persName` you just added in `sample.xml` and choose **Show/add ODD rule**.

![The context menu of the XML editor, opened on the persName element](/screenshots/show-rule.webp)

Your own ODD, `odd/custom.odd`, does not say anything about person names yet. The rule comes from `teipublisher.odd`, the default ODD on which yours is based. OPM Studio therefore asks whether to copy the rules for `persName` into your ODD, so that you can change them there. Click **Customize**.

The ODD opens in the visual editor. On the left you see `persName`, the only element your ODD defines so far. On the right are its rules, called *models*. There are quite a few of them, as the default ODD treats person names differently depending on where they appear and which output is being created: a name with a `@key` or `@ref` attribute, for instance, can show further information about the person. The models are tried from top to bottom, and the first one that fits is used. Our name has no attributes and is not in any special place, so none of the earlier models fits, and the last one applies. This is the model OPM Studio has opened for you.

Its **Behaviour** is `inline`: a person name runs along with the surrounding text, rather than starting a new block like a paragraph would. This is what we want, so leave it as it is. Only the styling is missing:

1. Scroll down to **Renditions** at the end of the model and click the **+** next to it.
2. Type the following into the field **Rendition CSS**:

```css
font-style: italic; color: #8b0000;
```

All the names of persons in both letters turn italic and red: a rule applies to every occurrence of the element, not only to the one you clicked.

![The last model of persName in the visual editor, and the italic red names in the output](/screenshots/odd-visual.webp)

To see what has been written to the file, click **Source** at the top right of the editor. At the end of the `elementSpec` for `persName` you find the model you just changed:

```xml
<elementSpec ident="persName" mode="change">
    <!-- … the other models copied from the default ODD … -->
    <model behaviour="inline">
        <outputRendition xml:space="preserve">
            font-style: italic; color: #8b0000;
        </outputRendition>
    </model>
</elementSpec>
```

![The same model in the source view of the ODD](/screenshots/odd-source.webp)

- `elementSpec ident="persName"` selects the element. In a DocBook or JATS project, you would pick one of their elements instead, for example `emphasis` or `italic`. `mode="change"` means that the models listed here replace the inherited ones for this element. This is why all of them were copied, not just the one you wanted to change.
- `model behaviour="inline"` is the model itself. It has no `predicate` (a condition) and no `output`, so it applies whenever no model above it does.
- `outputRendition` holds the styling, written in CSS.

The visual editor and the XML are two views of the same file: use whichever you find more comfortable. Click **Visual** to switch back.

This is the general pattern for all changes: find the element, decide on a *behaviour* (paragraph, heading, inline, note, link, …), and add styling where needed. The [TEI Publisher documentation](https://teipublisher.org/doc/documentation.xml?id=odd#odd) explains the available behaviours and includes a short tutorial on writing processing models. It also has a section on best practice for CSS styling.

::: tip One ODD for all formats
The same ODD is used for every output format, but a model can be limited to one of them. Click **typst**: the names are italic and red there as well. Now click **print**: they are not, because the default ODD has a separate model for print further up in the list, marked with a **print** label. With **print** still selected, go back to `sample.xml` and choose **Show/add ODD rule** on `persName` again. This time OPM Studio opens the print model, and you can add the same CSS to it.
:::

## 5. Add your own document

Now try one of your own TEI files. Drag it from your computer onto the OPM Studio window. It will be automatically placed in the `data` folder and become the document being shown. Most documents display reasonably well right away, since the default rules cover majority of the common elements: divisions, headings, paragraphs, notes, lists, tables, figures, verse, drama, and many more.

To go back to the sample, click `sample.xml` in the file list.

## 6. Take it with you

Your project is saved in the browser as you type. To keep a copy elsewhere, click the download arrow in the top bar (**Export .zip**). The zip contains an ordinary OPM project, which you can bring back into OPM Studio later, share with a colleague, or run with the `opm` command-line tool.

To save the output itself, use the download button above the output. For **epub** and **docx**, which cannot be previewed in the browser, this is the only option, so click one of them now and open the result in your e-book reader or word processor.

The line at the bottom of the output pane shows the `opm` command which produces the same result outside the browser.

## Next steps

- Open one of the examples on the project page to see what a finished project looks like, and try the **chunk** format to turn a long document, or a whole collection of them, into a website of linked pages.
- Create another project, selecting a profile, such as **registers**, to see what ready-made features can add.
- Read the [documentation](/documentation) for everything else OPM Studio can do, from uploading files to keeping a project in sync with a folder on your disk.
