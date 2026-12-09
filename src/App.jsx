
import { useState } from 'react'
import './App.css'

// Reusable dataset table
function DatasetTable({ data }) {
  return (
    <div className="table-container">
      <table>
        <thead>
          <tr>
            {data.column_names.map((column, index) => (
              <th key={index}>{column}</th>
            ))}
          </tr>
        </thead>

        <tbody>
          {data.preview.map((row, index) => (
            <tr key={index}>
              {data.column_names.map((column, colIndex) => (
                <td key={colIndex}>
                  {row[column] == null
                    ? 'N/A'
                    : String(row[column])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function App() {
  const [file, setFile] = useState(null)
  const [currentFile, setCurrentFile] = useState(null)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [history, setHistory] = useState([])

  // Cleaning options
  const [removeDuplicates, setRemoveDuplicates] = useState(false)
  const [trimSpaces, setTrimSpaces] = useState(false)
  const [removeMissing, setRemoveMissing] = useState(false)

  // Tidy options
  const [identifierColumns, setIdentifierColumns] = useState([])
  const [columnsToCombine, setColumnsToCombine] = useState([])
  const [variableName, setVariableName] = useState('Variable')
  const [valueName, setValueName] = useState('Value')

  // Automatic column suggestions
  const [suggestedGroups, setSuggestedGroups] = useState([])
  const [suggestionsChecked, setSuggestionsChecked] = useState(false)

  // AI summary
  const [aiSummary, setAiSummary] = useState('')
  const [summarizing, setSummarizing] = useState(false)

  // Send requests to FastAPI
  async function sendRequest(endpoint, formData) {
    const response = await fetch(`/api/${endpoint}`, {
      method: 'POST',
      body: formData,
    })

    const text = await response.text()
    let data

    try {
      data = JSON.parse(text)
    } catch {
      throw new Error(
        `Invalid server response (${response.status}). Check FastAPI.`
      )
    }

    if (!response.ok) {
      throw new Error(data.detail || 'Something went wrong.')
    }

    return data
  }

  // Reset tidy selections
  function resetColumns() {
    setIdentifierColumns([])
    setColumnsToCombine([])
    setSuggestedGroups([])
    setSuggestionsChecked(false)
    setAiSummary('')
  }

  // Select a new file
  function handleFileChange(e) {
    setFile(e.target.files[0] || null)
    setCurrentFile(null)
    setResult(null)
    setHistory([])
    setError('')
    resetColumns()
  }

  // Upload dataset
  async function handleUpload() {
    if (!file) {
      setError('Please select a dataset.')
      return
    }

    setLoading(true)
    setError('')

    const formData = new FormData()
    formData.append('file', file)

    try {
      const data = await sendRequest('upload', formData)

      setCurrentFile(file)
      setResult(data)
      setHistory([`Uploaded ${file.name}`])
      resetColumns()
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  // Update current dataset after cleaning or tidying
  function updateDataset(data, action) {
    const updatedFile = new File(
      [data.csv_data],
      'current_dataset.csv',
      { type: 'text/csv' }
    )

    setCurrentFile(updatedFile)

    setResult({
      filename: file.name,
      rows: data.cleaned_rows ?? data.tidy_rows,
      columns: data.columns.length,
      column_names: data.columns,
      preview: data.preview,
    })

    setHistory(prev => [...prev, action])
    resetColumns()
  }

  // Clean current dataset
  async function handleClean() {
    if (!currentFile) return

    setLoading(true)
    setError('')

    const formData = new FormData()
    formData.append('file', currentFile)
    formData.append('remove_duplicates', String(removeDuplicates))
    formData.append('trim_spaces', String(trimSpaces))
    formData.append('remove_missing', String(removeMissing))

    try {
      const data = await sendRequest('clean', formData)

      updateDataset(
        data,
        `Cleaned dataset: ${data.changes.join(', ') || 'No changes selected'}`
      )
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  // Select or deselect a column
  function toggleColumn(column, selected, setSelected) {
    setSelected(
      selected.includes(column)
        ? selected.filter(item => item !== column)
        : [...selected, column]
    )
  }

  // Detect related columns
  async function handleDetectGroups() {
    if (!currentFile) return

    setLoading(true)
    setError('')
    setSuggestedGroups([])
    setSuggestionsChecked(false)

    const formData = new FormData()
    formData.append('file', currentFile)

    try {
      const data = await sendRequest('suggest-columns', formData)
      setSuggestedGroups(data.suggestions)
      setSuggestionsChecked(true)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  // Apply a suggested group
  function useSuggestedGroup(columns) {
    setColumnsToCombine(columns)

    setIdentifierColumns(prev =>
      prev.filter(col => !columns.includes(col))
    )
  }

  // Tidy current dataset
  async function handleTidy() {
    if (!currentFile || !result) return

    if (!identifierColumns.length || !columnsToCombine.length) {
      setError('Select columns to keep and combine.')
      return
    }

    if (
      identifierColumns.some(col => columnsToCombine.includes(col))
    ) {
      setError('Columns cannot belong to both groups.')
      return
    }

    const newNames = [variableName.trim(), valueName.trim()]

    if (
      newNames.some(name => !name || result.column_names.includes(name)) ||
      newNames[0] === newNames[1]
    ) {
      setError('Enter two different, unused column names.')
      return
    }

    setLoading(true)
    setError('')

    const formData = new FormData()
    formData.append('file', currentFile)
    formData.append('identifier_columns', identifierColumns.join(','))
    formData.append('columns_to_combine', columnsToCombine.join(','))
    formData.append('variable_name', newNames[0])
    formData.append('value_name', newNames[1])

    try {
      const data = await sendRequest('tidy', formData)

      updateDataset(
        data,
        `Tidied dataset: combined ${columnsToCombine.length} columns`
      )
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  // Reset to original dataset
  async function handleReset() {
    if (!file) return

    setLoading(true)
    setError('')

    const formData = new FormData()
    formData.append('file', file)

    try {
      const data = await sendRequest('upload', formData)

      setCurrentFile(file)
      setResult(data)
      setHistory([`Uploaded ${file.name}`, 'Reset to original'])
      resetColumns()
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  // Generate AI summary
  async function handleSummary() {
    if (!currentFile || loading || summarizing) return

    setSummarizing(true)
    setError('')
    setAiSummary('')

    const formData = new FormData()
    formData.append('file', currentFile)

    try {
      const data = await sendRequest('summarize', formData)
      setAiSummary(data.summary)
    } catch (err) {
      setError(err.message)
    } finally {
      setSummarizing(false)
    }
  }

  // Download dataset as CSV
  function handleDownload() {
    if (!currentFile) return

    const url = URL.createObjectURL(currentFile)
    const link = document.createElement('a')

    link.href = url
    link.download = 'datafy_dataset.csv'
    link.click()

    URL.revokeObjectURL(url)
  }

  return (
    <div className="container">

      <h1>Datafy</h1>
      <p>Upload, clean, and organize your research data.</p>

      {/* FILE UPLOAD */}
      <input
        type="file"
        accept=".csv,.xlsx,.xls,.tsv"
        onChange={handleFileChange}
        disabled={loading || summarizing}
      />

      <button onClick={handleUpload} disabled={loading || summarizing}>
        {loading ? 'Processing...' : 'Upload Dataset'}
      </button>

      {error && <p className="error">{error}</p>}

      {result && (
        <div className="results">
          <div className="dashboard-layout">

            {/* LEFT COLUMN */}
            <div className="dashboard-left">

              <h2>Current Dataset</h2>

              <p><strong>Filename:</strong> {result.filename}</p>
              <p><strong>Rows:</strong> {result.rows}</p>
              <p><strong>Columns:</strong> {result.columns}</p>

              <h3>Dataset Preview</h3>
              <p>Showing the first 10 rows.</p>

              <DatasetTable data={result} />

              <button onClick={handleReset} disabled={loading || summarizing}>
                Reset to Original
              </button>

              <button onClick={handleDownload} disabled={loading || summarizing}>
                Download Current CSV
              </button>

              {/* DATASET HISTORY */}
              <div className="history-section">
                <h2>Dataset History</h2>

                <ul>
                  {history.map((item, index) => (
                    <li key={index}>{item}</li>
                  ))}
                </ul>
              </div>

              {/* AI SUMMARY */}
              <div className="ai-section">
                <h2>✧ AI Dataset Insights</h2>
                <p>Generate a simple explanation of your current dataset.</p>
                <p>
                  Dataset statistics and column names will be shared with
                  an external AI service. Only continue with non-sensitive data.
                </p>
                <button
                  onClick={handleSummary}
                  disabled={loading || summarizing}
                >
                  {summarizing ? 'Generating Summary...' : 'Generate AI Summary'}
                </button>

                {aiSummary && (
                  <div className="ai-summary">{aiSummary}</div>
                )}
              </div>

            </div>
            {/* END LEFT COLUMN */}

            {/* RIGHT COLUMN */}
            <div className="dashboard-right">

              {/* DATA CLEANING */}
              <div className="cleaning-section">
                <h2>Data Cleaning</h2>

                <label>
                  <input
                    type="checkbox"
                    checked={removeDuplicates}
                    onChange={e => setRemoveDuplicates(e.target.checked)}
                  />
                  Remove duplicate rows
                </label>

                <label>
                  <input
                    type="checkbox"
                    checked={trimSpaces}
                    onChange={e => setTrimSpaces(e.target.checked)}
                  />
                  Remove extra spaces
                </label>

                <label>
                  <input
                    type="checkbox"
                    checked={removeMissing}
                    onChange={e => setRemoveMissing(e.target.checked)}
                  />
                  Remove rows with missing values
                </label>

                <button onClick={handleClean} disabled={loading || summarizing}>
                  {loading ? 'Processing...' : 'Clean Dataset'}
                </button>
              </div>

              {/* TIDY DATA */}
              <div className="tidy-section">
                <h2>Tidy Data</h2>

                <p>
                  Combine related columns into a more organized format.
                </p>

                {/* AUTOMATIC SUGGESTIONS */}
                <div className="suggestions-section">
                  <h3>Automatic Column Suggestions</h3>

                  <p>
                    Find columns with similar naming patterns.
                  </p>

                  <button
                    onClick={handleDetectGroups}
                    disabled={loading || summarizing}
                  >
                    Find Related Columns
                  </button>

                  {suggestionsChecked && suggestedGroups.length === 0 && (
                    <p>No related column groups were detected.</p>
                  )}

                  {suggestedGroups.map((group, index) => (
                    <div className="suggested-group" key={index}>
                      <p>
                        <strong>{group.group}</strong>
                        {' '}({group.count} columns)
                      </p>

                      <p>{group.columns.join(', ')}</p>

                      <button
                        onClick={() => useSuggestedGroup(group.columns)}
                        disabled={loading || summarizing}
                      >
                        Select These Columns
                      </button>
                    </div>
                  ))}
                </div>

                {/* STEP 1 */}
                <h3>Step 1: Select columns to keep</h3>

                <p>
                  Choose columns that identify each record.
                </p>

                <div className="column-options">
                  {result.column_names.map(column => (
                    <label key={column}>
                      <input
                        type="checkbox"
                        checked={identifierColumns.includes(column)}
                        disabled={columnsToCombine.includes(column)}
                        onChange={() =>
                          toggleColumn(
                            column,
                            identifierColumns,
                            setIdentifierColumns
                          )
                        }
                      />
                      {column}
                    </label>
                  ))}
                </div>

                {/* STEP 2 */}
                <h3>Step 2: Select columns to combine</h3>

                <p>
                  Choose columns containing related measurements.
                </p>

                <div className="column-options">
                  {result.column_names.map(column => (
                    <label key={column}>
                      <input
                        type="checkbox"
                        checked={columnsToCombine.includes(column)}
                        disabled={identifierColumns.includes(column)}
                        onChange={() =>
                          toggleColumn(
                            column,
                            columnsToCombine,
                            setColumnsToCombine
                          )
                        }
                      />
                      {column}
                    </label>
                  ))}
                </div>

                {/* STEP 3 */}
                <h3>Step 3: Name your new columns</h3>

                <div className="tidy-names">
                  <label>
                    Category Column
                    <input
                      type="text"
                      value={variableName}
                      onChange={e => setVariableName(e.target.value)}
                      placeholder="Category"
                    />
                  </label>

                  <label>
                    Value Column
                    <input
                      type="text"
                      value={valueName}
                      onChange={e => setValueName(e.target.value)}
                      placeholder="Value"
                    />
                  </label>
                </div>

                <button onClick={handleTidy} disabled={loading || summarizing}>
                  {loading ? 'Processing...' : 'Tidy Dataset'}
                </button>
              </div>

            </div>
            {/* END RIGHT COLUMN */}

          </div>
        </div>
      )}
    </div>
  )
}

export default App
