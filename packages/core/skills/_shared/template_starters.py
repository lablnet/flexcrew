"""Small, deterministic starters. User data is mandatory; examples are never implicit facts."""
import argparse
from decimal import Decimal, ROUND_HALF_UP
import json
import os
from pathlib import Path
import sys
import tempfile


def money(value):
    return Decimal(str(value)).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)


def invoice(data, output):
    from docx import Document
    document = Document()
    document.add_heading('Invoice ' + str(data['number']), 0)
    for label, field in [('Seller', 'seller'), ('Buyer', 'buyer'), ('Currency', 'currency'),
                         ('Issue date', 'issue_date'), ('Due date', 'due_date')]:
        document.add_paragraph(f'{label}: {data[field]}')
    table = document.add_table(rows=1, cols=5)
    table.style = 'Light Shading Accent 1'
    for cell, label in zip(table.rows[0].cells, ['Description', 'Quantity', 'Unit price', 'Tax', 'Total']):
        cell.text = label
    subtotal = Decimal(0)
    tax = Decimal(0)
    if not data['items']:
        raise ValueError('Invoice requires at least one line item')
    for item in data['items']:
        quantity = Decimal(str(item['quantity']))
        price = money(item['unit_price'])
        rate = Decimal(str(item.get('tax_rate', 0)))
        if not all(value.is_finite() for value in (quantity, price, rate)) or quantity <= 0 or price < 0 or rate < 0 or rate > 1:
            raise ValueError('Invalid line item quantity, price, or fractional tax rate')
        amount = money(quantity * price)
        line_tax = money(amount * rate)
        subtotal += amount
        tax += line_tax
        for cell, value in zip(table.add_row().cells, [item['description'], quantity, price, line_tax, amount + line_tax]):
            cell.text = str(value)
    for label, value in [('Subtotal', subtotal), ('Tax', tax), ('Total payable', subtotal + tax)]:
        document.add_paragraph(f'{label}: {data["currency"]} {value:.2f}')
    document.add_paragraph(data.get('payment_details', '[Payment details required]'))
    document.save(output)


def style_workbook(workbook):
    from openpyxl.styles import Font, PatternFill
    for sheet in workbook:
        sheet.freeze_panes = 'A2'
        sheet.auto_filter.ref = sheet.dimensions
        for cell in sheet[1]:
            cell.font = Font(bold=True, color='FFFFFF')
            cell.fill = PatternFill('solid', fgColor='334155')
        for column in sheet.columns:
            sheet.column_dimensions[column[0].column_letter].width = 24


def tracker(data, output):
    from datetime import date
    from openpyxl import Workbook
    from openpyxl.worksheet.datavalidation import DataValidation
    workbook = Workbook()
    sheet = workbook.active
    sheet.title = 'Milestones'
    sheet.append(['ID', 'Task', 'Owner', 'Status', 'Start date', 'Due date', 'Progress', 'Risk', 'Dependencies'])
    for item in data['tasks']:
        progress = float(item.get('progress', 0))
        if not 0 <= progress <= 1:
            raise ValueError('Progress must be a fraction between 0 and 1')
        start = date.fromisoformat(item['start_date']) if item.get('start_date') else None
        due = date.fromisoformat(item['due_date']) if item.get('due_date') else None
        if start and due and due < start:
            raise ValueError('Due date precedes start date')
        sheet.append([item['id'], item['task'], item.get('owner', ''), item.get('status', 'Not Started'),
                      start, due, progress, item.get('risk', ''), item.get('dependencies', '')])
        if sheet.cell(sheet.max_row, 4).value not in ('Not Started', 'In Progress', 'Blocked', 'Complete'):
            raise ValueError('Unsupported task status')
        # User text is literal content, never an Excel formula or external reference.
        for column in (1, 2, 3, 4, 8, 9):
            cell = sheet.cell(sheet.max_row, column)
            if isinstance(cell.value, str):
                cell.data_type = 's'
    validation = DataValidation(type='list', formula1='"Not Started,In Progress,Blocked,Complete"')
    sheet.add_data_validation(validation)
    validation.add('D2:D10000')
    for row in sheet.iter_rows(min_row=2):
        row[4].number_format = row[5].number_format = 'yyyy-mm-dd'
        row[6].number_format = '0%'
    style_workbook(workbook)
    workbook.save(output)


def budget(data, output):
    from openpyxl import Workbook
    workbook = Workbook()
    sheet = workbook.active
    sheet.title = 'Budget'
    sheet.append(['Category', 'Budget', 'Actual', 'Variance', 'Variance %'])
    for index, item in enumerate(data['categories'], 2):
        planned, actual = money(item['budget']), money(item['actual'])
        if not all(Decimal(str(value)).is_finite() for value in (planned, actual)):
            raise ValueError('Budget amounts must be finite')
        sheet.append([item['name'], planned, actual, f'=C{index}-B{index}', f'=IF(B{index}=0,0,D{index}/B{index})'])
        sheet.cell(index, 1).data_type = 's'
    last = sheet.max_row
    if last < 2:
        raise ValueError('Budget requires at least one category')
    total = last + 1
    sheet.append(['Total', f'=SUM(B2:B{last})', f'=SUM(C2:C{last})', f'=C{total}-B{total}', f'=IF(B{total}=0,0,D{total}/B{total})'])
    for row in sheet.iter_rows(min_row=2):
        for cell in row[1:4]:
            cell.number_format = '#,##0.00;[Red](#,##0.00)'
        row[4].number_format = '0.0%'
    assumptions = workbook.create_sheet('Assumptions')
    assumptions.append(['Field', 'Value'])
    assumptions.append(['Currency', data['currency']])
    assumptions.append(['Period', data['period']])
    assumptions.append(['Variance convention', 'Actual minus budget; positive spending variance is overspend'])
    for row in assumptions:
        for cell in row:
            if isinstance(cell.value, str):
                cell.data_type = 's'
    style_workbook(workbook)
    workbook.save(output)


def pitch(data, output):
    from pptx import Presentation
    from pptx.util import Inches
    presentation = Presentation()
    presentation.slide_width, presentation.slide_height = Inches(13.333), Inches(7.5)
    if not data['slides']:
        raise ValueError('Pitch deck requires slides')
    for item in data['slides']:
        slide = presentation.slides.add_slide(presentation.slide_layouts[1])
        slide.shapes.title.text = item['title']
        body = slide.placeholders[1].text_frame
        body.clear()
        for index, bullet in enumerate(item.get('bullets', [])):
            paragraph = body.paragraphs[0] if index == 0 else body.add_paragraph()
            paragraph.text = str(bullet)
        slide.notes_slide.notes_text_frame.text = item.get('notes', '')
    presentation.save(output)


GENERATORS = {
    'template-invoice': (invoice, '.docx'),
    'template-project-tracker': (tracker, '.xlsx'),
    'template-financial-budget': (budget, '.xlsx'),
    'template-pitch-deck-investor': (pitch, '.pptx'),
}


def main(skill):
    parser = argparse.ArgumentParser(description='Create a starter from explicit JSON data; render separately for QA.')
    parser.add_argument('--input', required=True, help='JSON file matching assets/sample_input.json')
    args = parser.parse_args()
    try:
        data = json.loads(Path(args.input).read_text(encoding='utf8'))
        generator, extension = GENERATORS[skill]
        destination = Path(os.environ.get('FLEXCREW_OUTPUT_DIR', '.')).resolve()
        destination.mkdir(parents=True, exist_ok=True)
        output = destination / (skill.removeprefix('template-') + extension)
        with tempfile.TemporaryDirectory(prefix='.template-', dir=destination) as temporary:
            staging = Path(temporary) / output.name
            generator(data, staging)
            os.replace(staging, output)
        print(f'[OK] Created {output}; render and inspect before delivery. Spreadsheet formulas still require recalculation.')
    except Exception as error:
        print(f'[ERROR] {error}', file=sys.stderr)
        return 1
    return 0
