<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>{{ $note->number }}</title>
<style>
  @page { margin: 22px 26px; }
  body { font-family: 'DejaVu Sans', sans-serif; font-size: 10px; color: #14110f; }
  h1 { font-size: 15px; margin: 0; letter-spacing: 1px; }
  h2 { font-size: 13px; margin: 6px 0 2px; }
  table { width: 100%; border-collapse: collapse; }
  .muted { color: #555; }
  .r { text-align: right; }
  .lines { margin-top: 12px; }
  .lines th { background: #f2efe9; text-align: left; font-size: 9px; padding: 5px 4px; border-bottom: 1px solid #999; }
  .lines td { padding: 4px; border-bottom: 1px solid #e3ddd2; }
  .grand td { font-size: 12px; font-weight: bold; border-top: 1.5px solid #14110f; padding-top: 6px; }
  .demo { border: 1px dashed #b42318; color: #b42318; padding: 5px 8px; margin-bottom: 8px; font-weight: bold; text-align: center; }
  .box { border: 1px solid #ccc; padding: 6px 8px; margin-top: 8px; }
</style>
</head>
<body>
@if ($demo)<div class="demo">DEMO BUSINESS — sample data, not a real credit note</div>@endif
<table>
  <tr>
    <td style="width:60%; vertical-align:top">
      <h1>CREDIT NOTE</h1>
      <h2>{{ $seller['name'] }}</h2>
      @if (! empty($seller['address']))<div>{{ $seller['address'] }}</div>@endif
      @if (! empty($seller['gstin']))<div><strong>GSTIN:</strong> {{ $seller['gstin'] }}</div>@endif
    </td>
    <td class="r" style="vertical-align:top">
      <div><strong>Credit note no.:</strong> {{ $note->number }}</div>
      <div><strong>Date:</strong> {{ $issued }}</div>
      <div><strong>Against bill:</strong> {{ $invoice->number }} ({{ $invoice->business_date->format('d M Y') }})</div>
      <div><strong>Paid back by:</strong> {{ strtoupper($note->mode) }}@if ($note->reference) · {{ $note->reference }}@endif</div>
    </td>
  </tr>
</table>
@if ($invoice->buyer)
  <div class="box"><strong>Issued to:</strong> {{ $invoice->buyer['name'] ?? '' }}
    @if (! empty($invoice->buyer['phone'])) · {{ $invoice->buyer['phone'] }} @endif
    @if (! empty($invoice->buyer['gstin'])) · GSTIN {{ $invoice->buyer['gstin'] }} @endif</div>
@endif
<div class="box"><strong>Reason:</strong> {{ $note->reason }}</div>

<table class="lines">
  <thead><tr><th>GST %</th><th class="r">Taxable value</th><th class="r">CGST</th><th class="r">SGST</th></tr></thead>
  <tbody>
    @foreach ($note->rates as $r)
      <tr><td>{{ rtrim(rtrim(number_format((float) $r['rate'], 2), '0'), '.') }}%</td><td class="r">{{ $money($r['taxable']) }}</td><td class="r">{{ $money($r['cgst']) }}</td><td class="r">{{ $money($r['sgst']) }}</td></tr>
    @endforeach
    @if ((float) $note->other != 0)
      <tr><td>Packaging / round off</td><td class="r" colspan="3">{{ $money($note->other) }}</td></tr>
    @endif
    <tr class="grand"><td>Total refunded</td><td class="r" colspan="3">₹{{ $money($note->total) }}</td></tr>
    <tr><td colspan="4" class="muted">{{ $words }}</td></tr>
  </tbody>
</table>
<p class="muted" style="margin-top:14px">Computer-generated credit note; no signature required. It reduces the GST on bill {{ $invoice->number }}.</p>
</body>
</html>
