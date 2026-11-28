package controllers

import (
	"bytes"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"testing"
)

func pngBytes(w, h int) []byte {
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	for x := 0; x < w; x++ {
		img.Set(x, x%h, color.RGBA{255, 0, 0, 255})
	}
	var b bytes.Buffer
	png.Encode(&b, img)
	return b.Bytes()
}

func TestNormaliseAvatar(t *testing.T) {
	out, err := normaliseAvatar(pngBytes(256, 256))
	if err != nil {
		t.Fatal(err)
	}
	if _, err := jpeg.Decode(bytes.NewReader(out)); err != nil {
		t.Fatal("output is not a JPEG:", err)
	}
	if _, err := normaliseAvatar([]byte("<svg onload=alert(1)></svg>")); err == nil {
		t.Fatal("SVG accepted")
	}
	if _, err := normaliseAvatar([]byte("GIF89a....")); err == nil {
		t.Fatal("GIF accepted")
	}
	if _, err := normaliseAvatar(pngBytes(10, 10)); err == nil {
		t.Fatal("tiny image accepted")
	}
	// header claims huge dimensions: rejected before decoding pixels
	huge := pngBytes(64, 64)
	copy(huge[16:24], []byte{0, 0, 0x4e, 0x20, 0, 0, 0x4e, 0x20}) // 20000x20000 in IHDR
	if _, err := normaliseAvatar(huge); err == nil {
		t.Fatal("decompression bomb accepted")
	}
	// EXIF/metadata stripped: a JPEG with an APP1 segment comes back without it
	var j bytes.Buffer
	jpeg.Encode(&j, image.NewRGBA(image.Rect(0, 0, 64, 64)), nil)
	withExif := append([]byte{0xFF, 0xD8, 0xFF, 0xE1, 0x00, 0x10, 'E', 'x', 'i', 'f', 0, 0, 'G', 'P', 'S', '!', '!', '!', '!', '!'}, j.Bytes()[2:]...)
	out, err = normaliseAvatar(withExif)
	if err != nil {
		t.Fatal(err)
	}
	if bytes.Contains(out, []byte("Exif")) || bytes.Contains(out, []byte("GPS")) {
		t.Fatal("metadata not stripped")
	}
}

func TestCleanName(t *testing.T) {
	if n, ok := cleanName("  Shivang   Kumar "); !ok || n != "Shivang Kumar" {
		t.Fatal(n, ok)
	}
	for _, bad := range []string{"", "a", "ab\x00", string(make([]byte, 101))} {
		if _, ok := cleanName(bad); ok {
			t.Fatalf("%q accepted", bad)
		}
	}
	if _, ok := cleanName("Zoë"); !ok {
		t.Fatal("unicode name rejected")
	}
}
