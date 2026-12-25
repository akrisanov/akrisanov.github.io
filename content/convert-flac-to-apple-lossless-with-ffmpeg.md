+++
title = "Convert FLAC to Apple Lossless with FFmpeg"
description = "How to use FFmpeg to convert FLAC files to Apple Lossless without losing audio quality and then upload them to Apple Music."
date = 2023-10-23
draft = false

[taxonomies]
tags = ["ffmpeg", "apple-music", "audio", "flac", "alac"]

[extra]
keywords = "ffmpeg, apple-music, audio, flac, alac, lossless"
kind = "note"
static_thumbnail = "/images/social-convert-flac-to-apple-lossless-with-ffmpeg.png"

+++

I'm a longtime Apple Music user. Most of my so-called music collection is on the streaming service.
However, I occasionally buy rare or remastered releases ripped from CDs. These releases are usually
in the FLAC format, which Apple Music doesn't support. But I've found an easy workaround that
allows me to organize and play albums on the go.

The centerpiece of the workaround is FFmpeg. So if you don't already have it installed,
it's worth installing now.

```bash
brew install ffmpeg
```

<p class="media-caption code-caption">Install FFmpeg with Homebrew</p>

When the tool is ready to use, navigate to the folder containing the FLAC files and run the following script.

```bash
for file in *.flac; do
  ffmpeg -i "$file" -acodec alac -vcodec copy "$(basename "$file" .flac).m4a"
done

mkdir flac alac

for file in *.flac; do
  mv "$file" flac/
done

for file in *.m4a; do
  mv "$file" alac/
done
```

<p class="media-caption code-caption">My silly one-liner for converting FLAC to ALAC, spread over a few lines</p>

<figure class="article-figure">
  <img
    src="/images/Screenshot-2023-10-22-at-18.26.25.webp"
    alt="FLAC files for Susumu Hirasawa's album Siren in Finder"
    width="1160"
    height="900"
    loading="lazy"
    decoding="async"
  />
  <figcaption class="media-caption">Susumu Hirasawa – Siren [Limited Edition]</figcaption>
</figure>

The Bash script converts the audio to Apple Lossless (ALAC) and moves the resulting `.m4a` files
to the `alac` directory. The original files go into `flac`.

<figure class="article-figure">
  <img
    src="/images/Screenshot-2023-10-22-at-18.27.10.webp"
    alt="Converted M4A files in the ALAC directory in Finder"
    width="1160"
    height="1106"
    loading="lazy"
    decoding="async"
  />
  <figcaption class="media-caption">Converted ALAC files in Finder</figcaption>
</figure>

Finally, you can drag the `alac` directory into Apple Music to import the album and upload its tracks to the cloud.

<figure class="article-figure">
  <img
    src="/images/Screenshot-2023-10-22-at-18.27.41.webp"
    alt="The imported Siren album in Apple Music"
    width="1600"
    height="946"
    loading="lazy"
    decoding="async"
  />
  <figcaption class="media-caption">The uploaded album</figcaption>
</figure>

{% <callout title="Audio quality" kind="warning"> %}
You're probably wondering why this album has no Lossless icon in Apple Music. Well, it turns out
the audio quality of the FLAC files wasn't on par with what you'd expect from a lossless recording.
So make sure the releases you buy or rip use the right codec and sound as good as you expect.
{% </callout> %}
