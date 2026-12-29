<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Year summary FY {{ $s['year'] }}</title>
<style>
  @page { margin: 24px 28px; }
  body { font-family: 'DejaVu Sans', sans-serif; font-size: 9.5px; color: #14110f; }
  h1 { font-size: 16px; margin: 0; }
  h2 { font-size: 11.5px; margin: 16px 0 4px; border-bottom: 1px solid #999; padding-bottom: 3px; }
  table { width: 100%; border-collapse: collapse; }
  td, th { padding: 4px; text-align: left; border-bottom: 1px solid #ece6dc; }
  th { background: #fff1e6; font-size: 8.5px; }
  .r { text-align: right; }
  .muted { color: #555; }
  .total td { font-weight: bold; border-top: 1.5px solid #14110f; }
  .demo { border: 1px dashed #b42318; color: #b42318; padding: 5px 8px; margin-bottom: 8px; font-weight: bold; text-align: center; }
  .cols td { vertical-align: top; width: 50%; padding-right: 14px; border: 0; }
  .lock { display: inline-block; padding: 2px 6px; border: 1px solid #15803d; color: #15803d; font-weight: bold; }
</style>
</head>
<body>
@if ($demo)<div class="demo">DEMO BUSINESS — sample data</div>@endif
<h1>Year summary · FY {{ $s['year'] }} · {{ $s['business']['name'] }}</h1>
<div class="muted">
  1 April {{ substr($s['from'], 0, 4) }} – 31 March {{ substr($s['to'], 0, 4) }}
  @if ($s['business']['gstin']) · GSTIN {{ $s['business']['gstin'] }} @endif
  · printed {{ $printed }}
  @if ($s['locked']) · <span class="lock">BOOKS CLOSED</span> @endif
</div>

<h2>Month by month</h2>
<table>
  <thead>
    <tr><th>Month</th><th class="r">Bills</th><th class="r">Taxable</th><th class="r">CGST</th><th class="r">SGST</th><th class="r">Billed</th><th class="r">Refunds</th><th class="r">Net sales</th><th class="r">Expenses</th></tr>
  </thead>
  <tbody>
    @foreach ($s['months'] as $m)
      <tr>
        <td>{{ $m['label'] }}</td><td class="r">{{ $m['bills'] }}</td><td class="r">{{ $money($m['taxable']) }}</td><td class="r">{{ $money($m['cgst']) }}</td>
        <td class="r">{{ $money($m['sgst']) }}</td><td class="r">{{ $money($m['total']) }}</td><td class="r">{{ $money($m['refunds']) }}</td>
        <td class="r">{{ $money($m['net']) }}</td><td class="r">{{ $money($m['expenses']) }}</td>
      </tr>
    @endforeach
    <tr class="total">
      <td>Total</td><td class="r">{{ $s['totals']['bills'] }}</td><td class="r">{{ $money($s['totals']['taxable']) }}</td><td class="r">{{ $money($s['totals']['cgst']) }}</td>
      <td class="r">{{ $money($s['totals']['sgst']) }}</td><td class="r">{{ $money($s['totals']['total']) }}</td><td class="r">{{ $money($s['totals']['refunds']) }}</td>
      <td class="r">{{ $money($s['totals']['net']) }}</td><td class="r">{{ $money($s['totals']['expenses']) }}</td>
    </tr>
  </tbody>
</table>

<table class="cols"><tr><td>
<h2>GST by rate (after refunds)</h2>
<table>
  <tr><th>GST %</th><th class="r">Taxable</th><th class="r">GST</th></tr>
  @forelse ($s['gst_by_rate'] as $g)
    <tr><td>{{ rtrim(rtrim(number_format($g['rate'], 2), '0'), '.') }}%</td><td class="r">{{ $money($g['taxable']) }}</td><td class="r">{{ $money($g['tax']) }}</td></tr>
  @empty
    <tr><td colspan="3" class="muted">No bills this year.</td></tr>
  @endforelse
</table>
<h2>Documents</h2>
<table>
  <tr><td>Bills</td><td class="r">{{ $s['first_bill'] ? $s['first_bill'].' – '.$s['last_bill'] : '—' }}</td></tr>
  <tr><td>Cancelled bills</td><td class="r">{{ $s['cancelled'] }}</td></tr>
  <tr><td>Credit notes</td><td class="r">{{ $s['credit_notes'] }}</td></tr>
</table>
</td><td>
<h2>Expenses by category</h2>
<table>
  @forelse ($s['expenses_by_category'] as $e)
    <tr><td>{{ ucwords(str_replace('_', ' ', $e['category'])) }}</td><td class="r">{{ $money($e['amount']) }}</td></tr>
  @empty
    <tr><td class="muted">No expenses recorded.</td></tr>
  @endforelse
  <tr class="total"><td>Total</td><td class="r">{{ $money($s['totals']['expenses']) }}</td></tr>
</table>
</td></tr></table>

<p class="muted" style="margin-top:14px">From the bills and credit notes in NikoBite. Orders paid without a bill (website, online) are in the monthly GST report. For your CA to check; NikoBite does not file returns.</p>
</body>
</html>
