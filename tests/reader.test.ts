import { expect, test } from 'bun:test';
import { parseHTML } from 'linkedom';
import { articleBlocks } from '../src/lib/reader';

function documentOf(body: string) {
  const { document } = parseHTML(`<html><head><title>Field notes</title></head><body>${body}</body></html>`);
  for (const node of document.querySelectorAll<HTMLElement>('*')) node.checkVisibility = () => !node.hidden;
  return document;
}

function page(content: string) {
  return documentOf(`<main>${content}</main>`);
}

test('keeps the actual title and prose list while rejecting topic links inside the article', () => {
  const doc = page(`<article>
    <header><h1>Field notes</h1>
      <dl><dt>Topics</dt><dd><ul>
        <li><a href="/trees">Trees</a></li><li><a href="/sky">Sky</a></li>
      </ul></dd></dl>
    </header>
    <p>We walked for a few miles along the coast before stopping to make notes.</p>
    <ul><li>Read the <a href="/guide">field guide</a>.</li><li>Look up.</li></ul>
    <blockquote>Follow the light.</blockquote>
  </article>`);
  const original = doc.body.innerHTML;
  const blocks = articleBlocks(doc);
  expect(blocks.map(node => node.textContent)).toEqual([
    'Field notes', 'We walked for a few miles along the coast before stopping to make notes.',
    'Read the field guide.', 'Look up.', 'Follow the light.',
  ]);
  expect(blocks[1]).toBe(doc.querySelector('p')!);
  expect(doc.body.innerHTML).toBe(original);
});

test('maps repeated text to its own source node and skips surrounding UI', () => {
  const doc = page(`
    <div role="complementary"><p>The sea is calm today.</p></div>
    <article><h1>Field notes</h1><div>The sea is calm today.</div><div>The sea is calm today.</div></article>
    <nav><p>More stories</p></nav>`);
  expect(articleBlocks(doc)).toEqual([...doc.querySelectorAll<HTMLElement>('article > *')]);
});

test('a link directory does not become an article when there is no prose', () => {
  const doc = page(`<h1>Directory</h1><ul>
    <li><a href="/a">Announcements</a></li><li><a href="/b">Research</a></li>
  </ul>`);
  expect(articleBlocks(doc)).toHaveLength(0);
});

test('maps blank-line paragraphs alongside regular blocks without changing the page', () => {
  const doc = page(`<nav>Menu<br><br>Archives</nav>
    <span><h1>Field notes<br></h1>
    We followed the river downstream for a mile.<br>
    <br>We saw a <b>heron</b> near the bridge.<br><br>
    <p>We rested on the bank.</p>
    Then we walked back along the other side.</span>
    <footer>Contact<br><br>Terms</footer>`);
  const original = doc.body.innerHTML;
  expect(articleBlocks(doc).map(node => node.textContent!.trim())).toEqual([
    'Field notes', 'We followed the river downstream for a mile.', 'We saw a heron near the bridge.',
    'We rested on the bank.', 'Then we walked back along the other side.',
  ]);
  expect(doc.body.innerHTML).toBe(original);
});

test('recovers an introduction separated from the body without adding the byline', () => {
  const doc = page(`
    <div class="header">
      <h1>Field notes</h1>
      <section><p>What can we learn from the path of a river?</p></section>
      <p itemprop="author">River Club</p>
    </div>
    <article>
      <h2>The estuary</h2>
      <p>Near the coast, the river slows down and the channels start to widen.</p>
      <p>The cliffs gradually give way to low banks and sandy beaches.</p>
    </article>`);
  expect(articleBlocks(doc).map(node => node.textContent)).toEqual([
    'Field notes', 'What can we learn from the path of a river?', 'The estuary',
    'Near the coast, the river slows down and the channels start to widen.',
    'The cliffs gradually give way to low banks and sandy beaches.',
  ]);
});

test('adds referenced footnotes once, excluding generic superscripts and bibliography entries', () => {
  const doc = page(`<article><h1>Field notes</h1>
    <p>We came back later in the day.<sup><a role="doc-noteref" href="#note">1</a></sup></p>
    <p>There was mist over the water.<a role="doc-noteref" href="#note">1</a>
      <sup><a href="#citation">2</a></sup><a data-footnote-ref href="#other">3</a></p>
    <ol class="references"><li id="citation">The field guide, 1998.</li></ol>
    <ul><li><cite>Further reading</cite></li></ul>
    <footer><p id="note">The tides were high.</p><ol><li id="other"><p>Near the pier.</p></li></ol>
      <p>Site information.</p></footer>
  </article>`);
  const blocks = articleBlocks(doc);
  expect(blocks.map(n => n.textContent)).toEqual([
    'Field notes', 'We came back later in the day.1', 'There was mist over the water.1\n      23',
    'The tides were high.', 'Near the pier.',
  ]);
});

test('retries past unlikely page wrappers and ignores non-title h1 elements', () => {
  const prose = 'We followed the river past the old bridge and recorded how the current shifted along the gravel bar. '.repeat(6).trim();
  const doc = documentOf(`
    <span class="Header-headerHeight">
      <div class="post">
        <div class="post-title">
          <h1>159</h1>
          <h1><a href="/field-notes">Field notes</a></h1>
          <h1 hidden>Draft title</h1>
          <h1>159</h1>
        </div>
        <div class="post-content">
          <h2>Summary</h2>
          <p>${prose}</p>
        </div>
      </div>
    </span>
    <div style="opacity:0.001">x</div>`);
  expect(articleBlocks(doc).map(node => node.textContent)).toEqual([
    'Field notes', 'Summary', prose,
  ]);
});

test('excludes comment sections when article prose exists, without dropping comment-only threads or selection-comment wrappers', () => {
  const prose = 'We followed the river past the old bridge and recorded how the current shifted along the gravel bar. '.repeat(6).trim();
  const comment = 'Thanks for writing this up, I noticed the same shift near the downstream bend last week. '.repeat(3).trim();
  const articleWithComments = documentOf(`
    <span class="Header-headerHeight">
      <div class="post">
        <h1>Field notes</h1>
        <div class="commentOnSelection">
          <div id="postContent"><p>${prose}</p></div>
        </div>
        <div class="PostsPage-commentsSection">
          <div class="CommentsListSection-root"><p>${comment}</p></div>
        </div>
      </div>
    </span>`);
  expect(articleBlocks(articleWithComments).map(node => node.textContent)).toEqual(['Field notes', prose]);

  const threadOnly = documentOf(`
    <main>
      <h1>Discussion</h1>
      <div class="comment-list"><p>${comment}</p><p>${prose}</p></div>
    </main>`);
  expect(articleBlocks(threadOnly).map(node => node.textContent)).toEqual(['Discussion', comment, prose]);
});

test('recovers a hero title and lead placed before main while ignoring site navbar headings', () => {
  const prose = 'We followed the river past the old bridge and recorded how the current shifted along the gravel bar. '.repeat(4).trim();
  const heroPage = documentOf(`
    <header><h1>Site Name</h1><nav><a href="/about">About</a></nav></header>
    <section class="hero">
      <h1>Looped Transformers</h1>
      <p>How repeated layers work in practice.</p>
    </section>
    <section class="content-grid"><main><p>${prose}</p></main></section>`);
  expect(articleBlocks(heroPage).map(node => node.textContent)).toEqual([
    'Looped Transformers', 'How repeated layers work in practice.', prose,
  ]);

  const flatHero = documentOf(`
    <h1>Looped Transformers</h1>
    <p>How repeated layers work in practice.</p>
    <main><p>${prose}</p></main>
    <p>Footer note</p>`);
  expect(articleBlocks(flatHero).map(node => node.textContent)).toEqual([
    'Looped Transformers', 'How repeated layers work in practice.', prose,
  ]);

  const bannerOnly = documentOf(`
    <div role="banner"><h1>Site Name</h1><nav><a href="/about">About</a></nav></div>
    <main><p>${prose}</p></main>`);
  expect(articleBlocks(bannerOnly).map(node => node.textContent)).toEqual([prose]);
});
