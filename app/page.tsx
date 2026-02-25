'use client'

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { callAIAgent } from '@/lib/aiAgent'
import parseLLMJson from '@/lib/jsonParser'
import { copyToClipboard } from '@/lib/clipboard'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  HiOutlinePlus, HiOutlineTrash, HiOutlineDownload, HiOutlineSearch,
  HiOutlineChevronUp, HiOutlineChevronDown, HiOutlineChevronLeft,
  HiOutlineDocument, HiOutlineDuplicate,
  HiOutlineEye, HiOutlinePencil, HiOutlineX, HiOutlineCode,
  HiOutlineTemplate, HiOutlinePhotograph, HiOutlineStar,
  HiOutlineCollection, HiOutlineCog, HiOutlineClipboard,
  HiOutlineArrowLeft, HiOutlineRefresh
} from 'react-icons/hi'

// ─── AGENT IDS ──────────────────────────────────────────────────────────────────
const PAGE_DESIGN_AGENT_ID = '699ec02a3d118ff83353feec'
const SECTION_REFINER_AGENT_ID = '699ec02af3ff0136787b89e8'

// ─── TYPES ──────────────────────────────────────────────────────────────────────
interface DesignComponent {
  type: string
  content: string
  style_hint: string
}

interface DesignSection {
  id: string
  type: string
  order: number
  title: string
  subtitle: string
  layout: string
  visual_notes: string
  components: DesignComponent[]
}

interface PageMeta {
  page_type: string
  tone: string
  color_direction: string
  typography_notes: string
}

interface RefinementEntry {
  prompt: string
  timestamp: string
  previous_section: DesignSection
}

interface Project {
  id: string
  name: string
  description: string
  page_type: string
  tone: string
  target_audience: string
  sections: DesignSection[]
  page_meta: PageMeta | null
  refinement_history: Record<string, RefinementEntry[]>
  created_at: string
  updated_at: string
}

type ViewType = 'dashboard' | 'create' | 'editor'

// ─── LOCAL STORAGE ──────────────────────────────────────────────────────────────
const STORAGE_KEY = 'designflow_projects'

function loadProjects(): Project[] {
  if (typeof window === 'undefined') return []
  try {
    const data = localStorage.getItem(STORAGE_KEY)
    return data ? JSON.parse(data) : []
  } catch {
    return []
  }
}

function saveProjects(projects: Project[]) {
  if (typeof window === 'undefined') return
  localStorage.setItem(STORAGE_KEY, JSON.stringify(projects))
}

function generateId(): string {
  return Date.now().toString(36) + Math.random().toString(36).substring(2, 9)
}

// ─── SECTION TYPE ICON MAP ──────────────────────────────────────────────────────
function getSectionIcon(type: string) {
  const t = (type || '').toLowerCase()
  if (t.includes('hero')) return <HiOutlineStar className="w-4 h-4" />
  if (t.includes('feature')) return <HiOutlineCollection className="w-4 h-4" />
  if (t.includes('pricing') || t.includes('price')) return <HiOutlineDocument className="w-4 h-4" />
  if (t.includes('testimonial')) return <HiOutlineStar className="w-4 h-4" />
  if (t.includes('faq')) return <HiOutlineTemplate className="w-4 h-4" />
  if (t.includes('footer')) return <HiOutlineCode className="w-4 h-4" />
  if (t.includes('nav')) return <HiOutlineTemplate className="w-4 h-4" />
  if (t.includes('cta') || t.includes('call')) return <HiOutlinePencil className="w-4 h-4" />
  if (t.includes('about')) return <HiOutlinePhotograph className="w-4 h-4" />
  if (t.includes('contact')) return <HiOutlinePencil className="w-4 h-4" />
  if (t.includes('gallery') || t.includes('image')) return <HiOutlinePhotograph className="w-4 h-4" />
  return <HiOutlineTemplate className="w-4 h-4" />
}

// ─── MARKDOWN RENDERER ──────────────────────────────────────────────────────────
function formatInline(text: string) {
  const parts = text.split(/\*\*(.*?)\*\*/g)
  if (parts.length === 1) return text
  return parts.map((part, i) =>
    i % 2 === 1 ? (
      <strong key={i} className="font-medium">
        {part}
      </strong>
    ) : (
      part
    )
  )
}

function renderMarkdown(text: string) {
  if (!text) return null
  return (
    <div className="space-y-1">
      {text.split('\n').map((line, i) => {
        if (line.startsWith('### '))
          return <h4 key={i} className="font-medium text-sm mt-3 mb-1 tracking-wider">{line.slice(4)}</h4>
        if (line.startsWith('## '))
          return <h3 key={i} className="font-medium text-base mt-3 mb-1 tracking-wider">{line.slice(3)}</h3>
        if (line.startsWith('# '))
          return <h2 key={i} className="font-medium text-lg mt-4 mb-2 tracking-wider font-serif">{line.slice(2)}</h2>
        if (line.startsWith('- ') || line.startsWith('* '))
          return <li key={i} className="ml-4 list-disc text-sm font-light leading-relaxed">{formatInline(line.slice(2))}</li>
        if (/^\d+\.\s/.test(line))
          return <li key={i} className="ml-4 list-decimal text-sm font-light leading-relaxed">{formatInline(line.replace(/^\d+\.\s/, ''))}</li>
        if (!line.trim()) return <div key={i} className="h-1" />
        return <p key={i} className="text-sm font-light leading-relaxed">{formatInline(line)}</p>
      })}
    </div>
  )
}

// ─── SAMPLE DATA ────────────────────────────────────────────────────────────────
function createSampleProject(): Project {
  return {
    id: 'sample_1',
    name: 'Artisan Coffee Co.',
    description: 'A premium landing page for a specialty coffee roaster featuring hero, about, product showcase, and contact sections.',
    page_type: 'Landing Page',
    tone: 'professional',
    target_audience: 'Coffee enthusiasts and specialty buyers',
    sections: [
      {
        id: 'sec_hero',
        type: 'hero',
        order: 0,
        title: 'Crafted with Precision',
        subtitle: 'Single-origin beans, roasted to perfection in small batches.',
        layout: 'split-screen',
        visual_notes: 'Full-bleed hero image on right, text left-aligned with generous whitespace. Muted earth tones.',
        components: [
          { type: 'heading', content: 'Crafted with Precision', style_hint: 'Display serif, champagne gold accent' },
          { type: 'paragraph', content: 'Single-origin beans sourced from ethical farms, roasted in small batches.', style_hint: 'Light weight, generous line height' },
          { type: 'cta_button', content: 'Explore Our Roasts', style_hint: 'Minimal outlined button with hover fill' }
        ]
      },
      {
        id: 'sec_about',
        type: 'about',
        order: 1,
        title: 'Our Story',
        subtitle: 'From farm to cup, every step matters.',
        layout: 'centered',
        visual_notes: 'Clean centered text block with thin separator lines above and below.',
        components: [
          { type: 'heading', content: 'Our Story', style_hint: 'Serif, medium weight' },
          { type: 'paragraph', content: 'Founded in 2018, we partner directly with farmers across Ethiopia, Colombia, and Guatemala.', style_hint: 'Body text, light' }
        ]
      },
      {
        id: 'sec_features',
        type: 'features',
        order: 2,
        title: 'What Sets Us Apart',
        subtitle: 'Quality at every level.',
        layout: 'three-column-grid',
        visual_notes: 'Three cards with icons, minimal borders, ample padding.',
        components: [
          { type: 'feature_card', content: 'Direct Trade - We buy directly from farmers at premium prices.', style_hint: 'Icon top, text below' },
          { type: 'feature_card', content: 'Small Batch - Every roast is crafted in batches under 50 lbs.', style_hint: 'Icon top, text below' },
          { type: 'feature_card', content: 'Fresh Delivery - Roasted and shipped within 48 hours.', style_hint: 'Icon top, text below' }
        ]
      },
      {
        id: 'sec_cta',
        type: 'cta',
        order: 3,
        title: 'Ready to Experience the Difference?',
        subtitle: 'Join thousands of coffee lovers who start their mornings with us.',
        layout: 'centered',
        visual_notes: 'Subtle background accent, single prominent CTA button.',
        components: [
          { type: 'heading', content: 'Ready to Experience the Difference?', style_hint: 'Serif, elegant' },
          { type: 'cta_button', content: 'Shop Now', style_hint: 'Primary filled button, wide' }
        ]
      }
    ],
    page_meta: {
      page_type: 'Landing Page',
      tone: 'professional',
      color_direction: 'Warm neutrals with champagne gold accents. Cream backgrounds, charcoal text.',
      typography_notes: 'Serif headings for elegance, sans-serif body for readability. Light font weights throughout.'
    },
    refinement_history: {},
    created_at: new Date(Date.now() - 86400000 * 2).toISOString(),
    updated_at: new Date(Date.now() - 3600000).toISOString()
  }
}

function createSampleProject2(): Project {
  return {
    id: 'sample_2',
    name: 'Studio Noir Portfolio',
    description: 'A minimal portfolio website for a design studio.',
    page_type: 'Portfolio',
    tone: 'minimal',
    target_audience: 'Design clients and creative directors',
    sections: [
      {
        id: 'sec_intro',
        type: 'hero',
        order: 0,
        title: 'We Design Experiences',
        subtitle: 'A multidisciplinary design studio based in New York.',
        layout: 'full-width',
        visual_notes: 'Stark minimal hero, large type, no imagery.',
        components: [
          { type: 'heading', content: 'We Design Experiences', style_hint: 'Oversized serif' },
          { type: 'paragraph', content: 'Brand, Digital, Space.', style_hint: 'Uppercase, tracked out' }
        ]
      },
      {
        id: 'sec_work',
        type: 'gallery',
        order: 1,
        title: 'Selected Work',
        subtitle: '',
        layout: 'masonry-grid',
        visual_notes: 'Asymmetric grid of project thumbnails with hover reveal.',
        components: [
          { type: 'project_card', content: 'Lumiere Branding - Complete visual identity for a luxury hotel.', style_hint: 'Image with overlay text' },
          { type: 'project_card', content: 'Onda App - Mobile banking reimagined for Gen Z.', style_hint: 'Image with overlay text' }
        ]
      }
    ],
    page_meta: {
      page_type: 'Portfolio',
      tone: 'minimal',
      color_direction: 'Monochrome with occasional warm accents.',
      typography_notes: 'Large serif headings, minimal body text.'
    },
    refinement_history: {},
    created_at: new Date(Date.now() - 86400000 * 5).toISOString(),
    updated_at: new Date(Date.now() - 86400000).toISOString()
  }
}

// ─── ERROR BOUNDARY ─────────────────────────────────────────────────────────────
class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; error: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props)
    this.state = { hasError: false, error: '' }
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error: error.message }
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-background text-foreground">
          <div className="text-center p-8 max-w-md">
            <h2 className="text-xl font-medium mb-2 tracking-wider font-serif">Something went wrong</h2>
            <p className="text-muted-foreground mb-4 text-sm font-light">{this.state.error}</p>
            <button
              onClick={() => this.setState({ hasError: false, error: '' })}
              className="px-6 py-2 border border-foreground text-foreground text-sm tracking-wider hover:bg-foreground hover:text-background transition-colors"
            >
              Try again
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

// ─── AGENT STATUS BAR ───────────────────────────────────────────────────────────
function AgentStatusBar({ activeAgentId }: { activeAgentId: string | null }) {
  const agents = [
    { id: PAGE_DESIGN_AGENT_ID, name: 'Page Design Generator', purpose: 'Creates complete page design specifications from descriptions' },
    { id: SECTION_REFINER_AGENT_ID, name: 'Section Refiner', purpose: 'Refines and improves individual sections with targeted prompts' }
  ]

  return (
    <div className="border-t border-border bg-card px-6 py-2 flex items-center gap-6 flex-shrink-0">
      {agents.map(agent => (
        <div key={agent.id} className="flex items-center gap-2">
          <div className={`w-1.5 h-1.5 flex-shrink-0 ${activeAgentId === agent.id ? 'bg-primary animate-pulse' : 'bg-muted-foreground/30'}`} />
          <span className="text-xs font-light tracking-wider text-muted-foreground">{agent.name}</span>
          {activeAgentId === agent.id && (
            <span className="text-xs font-light tracking-wider text-primary">Active</span>
          )}
        </div>
      ))}
    </div>
  )
}

// ─── DASHBOARD VIEW ─────────────────────────────────────────────────────────────
function DashboardView({
  projects,
  onNewProject,
  onOpenProject,
  onDeleteProject,
  sampleData,
  onToggleSample
}: {
  projects: Project[]
  onNewProject: () => void
  onOpenProject: (id: string) => void
  onDeleteProject: (id: string) => void
  sampleData: boolean
  onToggleSample: (v: boolean) => void
}) {
  const [search, setSearch] = useState('')
  const [filterType, setFilterType] = useState('all')
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [sortBy, setSortBy] = useState<'date' | 'name'>('date')

  const filteredProjects = useMemo(() => {
    let filtered = [...projects]
    if (search.trim()) {
      const q = search.toLowerCase()
      filtered = filtered.filter(p =>
        p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q)
      )
    }
    if (filterType !== 'all') {
      filtered = filtered.filter(p => p.page_type === filterType)
    }
    if (sortBy === 'date') {
      filtered.sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())
    } else {
      filtered.sort((a, b) => a.name.localeCompare(b.name))
    }
    return filtered
  }, [projects, search, filterType, sortBy])

  const pageTypes = useMemo(() => {
    const types = new Set(projects.map(p => p.page_type))
    return Array.from(types)
  }, [projects])

  const formatDate = (dateStr: string) => {
    try {
      const d = new Date(dateStr)
      return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
    } catch {
      return ''
    }
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b border-border">
        <div className="max-w-6xl mx-auto px-8 py-8">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-3xl font-serif font-medium tracking-wider text-foreground">DesignFlow</h1>
              <p className="text-sm text-muted-foreground font-light tracking-wider mt-1">AI-Powered Page Design Specification</p>
            </div>
            <div className="flex items-center gap-6">
              <div className="flex items-center gap-2">
                <Label htmlFor="sample-toggle" className="text-xs text-muted-foreground tracking-wider uppercase font-light">Sample Data</Label>
                <Switch id="sample-toggle" checked={sampleData} onCheckedChange={onToggleSample} />
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Filters */}
      <div className="max-w-6xl mx-auto px-8 py-6">
        <div className="flex items-center gap-4 flex-wrap">
          <div className="relative flex-1 min-w-[240px] max-w-md">
            <HiOutlineSearch className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder="Search projects..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-10 rounded-none border-border font-light text-sm"
            />
          </div>
          <Select value={filterType} onValueChange={setFilterType}>
            <SelectTrigger className="w-44 rounded-none font-light text-sm">
              <SelectValue placeholder="All Types" />
            </SelectTrigger>
            <SelectContent className="rounded-none">
              <SelectItem value="all" className="font-light text-sm">All Types</SelectItem>
              {pageTypes.map(t => (
                <SelectItem key={t} value={t} className="font-light text-sm">{t}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={sortBy} onValueChange={(v) => setSortBy(v as 'date' | 'name')}>
            <SelectTrigger className="w-36 rounded-none font-light text-sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="rounded-none">
              <SelectItem value="date" className="font-light text-sm">By Date</SelectItem>
              <SelectItem value="name" className="font-light text-sm">By Name</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Projects Grid */}
      <div className="max-w-6xl mx-auto px-8 pb-32">
        {filteredProjects.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-24">
            <div className="w-16 h-16 border border-border flex items-center justify-center mb-6">
              <HiOutlineTemplate className="w-8 h-8 text-muted-foreground" />
            </div>
            <h3 className="text-lg font-serif font-medium tracking-wider mb-2">No projects yet</h3>
            <p className="text-sm text-muted-foreground font-light tracking-wider mb-8 text-center max-w-sm">
              Create your first design specification with AI assistance. Describe your vision and let the agent generate a complete page structure.
            </p>
            <Button
              onClick={onNewProject}
              variant="outline"
              className="rounded-none tracking-wider text-sm font-light px-8 py-5 border-foreground text-foreground hover:bg-foreground hover:text-background transition-colors"
            >
              <HiOutlinePlus className="w-4 h-4 mr-2" />
              New Project
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredProjects.map(project => (
              <Card
                key={project.id}
                className="rounded-none border border-border bg-card hover:shadow-md transition-shadow cursor-pointer group"
                onClick={() => onOpenProject(project.id)}
              >
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between">
                    <div className="flex-1 min-w-0">
                      <CardTitle className="text-base font-serif font-medium tracking-wider truncate">{project.name}</CardTitle>
                      <CardDescription className="text-xs font-light tracking-wider mt-1">{formatDate(project.updated_at)}</CardDescription>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="rounded-none opacity-0 group-hover:opacity-100 transition-opacity h-8 w-8 p-0"
                      onClick={(e) => { e.stopPropagation(); setDeleteId(project.id) }}
                    >
                      <HiOutlineTrash className="w-4 h-4 text-muted-foreground" />
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="pt-0">
                  <Badge variant="secondary" className="rounded-none text-xs tracking-wider font-light mb-3">{project.page_type}</Badge>
                  <p className="text-sm text-muted-foreground font-light leading-relaxed line-clamp-2">{project.description}</p>
                  <Separator className="my-3" />
                  <div className="flex items-center justify-between text-xs text-muted-foreground font-light tracking-wider">
                    <span>{Array.isArray(project.sections) ? project.sections.length : 0} sections</span>
                    <span className="capitalize">{project.tone}</span>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* FAB */}
      <div className="fixed bottom-8 right-8">
        <Button
          onClick={onNewProject}
          className="rounded-none h-14 w-14 p-0 bg-primary text-primary-foreground hover:bg-primary/90 shadow-md"
        >
          <HiOutlinePlus className="w-6 h-6" />
        </Button>
      </div>

      {/* Delete Confirmation Dialog */}
      <Dialog open={!!deleteId} onOpenChange={() => setDeleteId(null)}>
        <DialogContent className="rounded-none">
          <DialogHeader>
            <DialogTitle className="font-serif font-medium tracking-wider">Delete Project</DialogTitle>
            <DialogDescription className="font-light text-sm">This action cannot be undone. The project and all its sections will be permanently deleted.</DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="outline" className="rounded-none font-light tracking-wider" onClick={() => setDeleteId(null)}>Cancel</Button>
            <Button
              variant="destructive"
              className="rounded-none font-light tracking-wider"
              onClick={() => { if (deleteId) { onDeleteProject(deleteId); setDeleteId(null) } }}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Agent Status */}
      <div className="fixed bottom-0 left-0 right-0">
        <AgentStatusBar activeAgentId={null} />
      </div>
    </div>
  )
}

// ─── PROJECT CREATION VIEW ──────────────────────────────────────────────────────
function CreateView({
  onBack,
  onProjectCreated,
  setActiveAgentId
}: {
  onBack: () => void
  onProjectCreated: (project: Project) => void
  setActiveAgentId: (id: string | null) => void
}) {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [pageType, setPageType] = useState('Landing Page')
  const [tone, setTone] = useState('professional')
  const [audience, setAudience] = useState('')
  const [generating, setGenerating] = useState(false)
  const [error, setError] = useState('')
  const [advancedOpen, setAdvancedOpen] = useState(false)

  const pageTypes = ['Landing Page', 'Portfolio', 'Business', 'E-commerce', 'Blog']
  const tones = ['professional', 'playful', 'minimal', 'bold', 'elegant']

  const handleGenerate = async () => {
    if (!description.trim()) {
      setError('Please provide a description for your page design.')
      return
    }
    setError('')
    setGenerating(true)
    setActiveAgentId(PAGE_DESIGN_AGENT_ID)

    const message = `Create a complete page design specification for: ${description}
Page type: ${pageType}
Tone: ${tone}
${audience ? `Target audience: ${audience}` : ''}`

    try {
      const result = await callAIAgent(message, PAGE_DESIGN_AGENT_ID)
      if (result.success) {
        const parsed = parseLLMJson(result?.response?.result)
        if (parsed && parsed.sections && Array.isArray(parsed.sections)) {
          const sections: DesignSection[] = parsed.sections.map((s: any, i: number) => ({
            id: s.id || `section_${i}_${generateId()}`,
            type: s.type || 'unknown',
            order: s.order ?? i,
            title: s.title || '',
            subtitle: s.subtitle || '',
            layout: s.layout || 'default',
            visual_notes: s.visual_notes || '',
            components: Array.isArray(s.components) ? s.components.map((c: any) => ({
              type: c?.type || '',
              content: c?.content || '',
              style_hint: c?.style_hint || ''
            })) : []
          }))
          const pageMeta: PageMeta | null = parsed.page_meta ? {
            page_type: parsed.page_meta.page_type || pageType,
            tone: parsed.page_meta.tone || tone,
            color_direction: parsed.page_meta.color_direction || '',
            typography_notes: parsed.page_meta.typography_notes || ''
          } : null

          const project: Project = {
            id: generateId(),
            name: name.trim() || 'Untitled Project',
            description,
            page_type: pageType,
            tone,
            target_audience: audience,
            sections,
            page_meta: pageMeta,
            refinement_history: {},
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString()
          }
          onProjectCreated(project)
        } else {
          setError('The agent response did not contain valid sections. Please try again.')
        }
      } else {
        setError(result?.error || 'Generation failed. Please try again.')
      }
    } catch (err) {
      setError('An unexpected error occurred. Please try again.')
      console.error('Generation failed:', err)
    } finally {
      setGenerating(false)
      setActiveAgentId(null)
    }
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border">
        <div className="max-w-2xl mx-auto px-8 py-6">
          <button
            onClick={onBack}
            className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors font-light tracking-wider"
          >
            <HiOutlineArrowLeft className="w-4 h-4" />
            Back to Dashboard
          </button>
        </div>
      </header>

      <div className="max-w-2xl mx-auto px-8 py-12">
        <h2 className="text-2xl font-serif font-medium tracking-wider mb-2">New Project</h2>
        <p className="text-sm text-muted-foreground font-light tracking-wider mb-10">Describe your page and let AI generate a design specification.</p>

        <div className="space-y-8">
          {/* Project Name */}
          <div className="space-y-2">
            <Label className="text-xs tracking-wider uppercase text-muted-foreground font-light">Project Name</Label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Artisan Coffee Landing Page"
              className="rounded-none border-border font-light text-sm"
            />
          </div>

          {/* Page Type */}
          <div className="space-y-3">
            <Label className="text-xs tracking-wider uppercase text-muted-foreground font-light">Page Type</Label>
            <div className="flex flex-wrap gap-2">
              {pageTypes.map(t => (
                <button
                  key={t}
                  onClick={() => setPageType(t)}
                  className={`px-4 py-2 text-sm tracking-wider font-light border transition-colors ${pageType === t ? 'bg-primary text-primary-foreground border-primary' : 'border-border text-foreground hover:border-foreground'}`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          {/* Description */}
          <div className="space-y-2">
            <Label className="text-xs tracking-wider uppercase text-muted-foreground font-light">Description</Label>
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the page you want to design. For example: A premium landing page for a specialty coffee roaster. Should include a bold hero with brand statement, about section with origin story, product showcase grid, customer testimonials, and a newsletter signup CTA."
              className="rounded-none border-border font-light text-sm min-h-[160px] leading-relaxed"
              rows={6}
            />
          </div>

          {/* Advanced Options */}
          <Collapsible open={advancedOpen} onOpenChange={setAdvancedOpen}>
            <CollapsibleTrigger className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors font-light tracking-wider">
              <HiOutlineCog className="w-4 h-4" />
              Advanced Options
              {advancedOpen ? <HiOutlineChevronUp className="w-3 h-3" /> : <HiOutlineChevronDown className="w-3 h-3" />}
            </CollapsibleTrigger>
            <CollapsibleContent className="pt-6 space-y-6">
              <div className="space-y-3">
                <Label className="text-xs tracking-wider uppercase text-muted-foreground font-light">Tone</Label>
                <div className="flex flex-wrap gap-2">
                  {tones.map(t => (
                    <button
                      key={t}
                      onClick={() => setTone(t)}
                      className={`px-4 py-2 text-sm tracking-wider font-light border capitalize transition-colors ${tone === t ? 'bg-primary text-primary-foreground border-primary' : 'border-border text-foreground hover:border-foreground'}`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-2">
                <Label className="text-xs tracking-wider uppercase text-muted-foreground font-light">Target Audience</Label>
                <Input
                  value={audience}
                  onChange={(e) => setAudience(e.target.value)}
                  placeholder="e.g. Tech-savvy millennials, Design professionals"
                  className="rounded-none border-border font-light text-sm"
                />
              </div>
            </CollapsibleContent>
          </Collapsible>

          {/* Error */}
          {error && (
            <div className="border border-destructive/30 bg-destructive/5 p-4">
              <p className="text-sm text-destructive font-light">{error}</p>
            </div>
          )}

          {/* Generate Button */}
          <Button
            onClick={handleGenerate}
            disabled={generating || !description.trim()}
            className="w-full rounded-none py-6 tracking-wider text-sm font-light bg-foreground text-background hover:bg-foreground/90"
          >
            {generating ? (
              <span className="flex items-center gap-3">
                <HiOutlineRefresh className="w-4 h-4 animate-spin" />
                Generating Design Specification...
              </span>
            ) : (
              'Generate Design'
            )}
          </Button>

          {/* Generation Loading Skeleton */}
          {generating && (
            <div className="space-y-4 pt-4">
              <p className="text-xs text-muted-foreground font-light tracking-wider text-center">The AI agent is analyzing your requirements and creating sections...</p>
              <div className="space-y-3">
                <Skeleton className="h-16 w-full rounded-none" />
                <Skeleton className="h-16 w-full rounded-none" />
                <Skeleton className="h-16 w-3/4 rounded-none" />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Agent Status at bottom */}
      <div className="fixed bottom-0 left-0 right-0">
        <AgentStatusBar activeAgentId={generating ? PAGE_DESIGN_AGENT_ID : null} />
      </div>
    </div>
  )
}

// ─── EDITOR VIEW ────────────────────────────────────────────────────────────────
function EditorView({
  project,
  onUpdateProject,
  onBack,
  onExport,
  setActiveAgentId,
  activeAgentId
}: {
  project: Project
  onUpdateProject: (project: Project) => void
  onBack: () => void
  onExport: () => void
  setActiveAgentId: (id: string | null) => void
  activeAgentId: string | null
}) {
  const [selectedSectionId, setSelectedSectionId] = useState<string | null>(
    Array.isArray(project.sections) && project.sections.length > 0 ? project.sections[0]?.id ?? null : null
  )
  const [editingName, setEditingName] = useState(false)
  const [projectName, setProjectName] = useState(project.name)
  const [refinementPrompt, setRefinementPrompt] = useState('')
  const [refining, setRefining] = useState(false)
  const [refineError, setRefineError] = useState('')
  const [changeSummary, setChangeSummary] = useState('')
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [refinePanelOpen, setRefinePanelOpen] = useState(true)
  const [addSectionPrompt, setAddSectionPrompt] = useState('')
  const [addingSectionOpen, setAddingSectionOpen] = useState(false)
  const [addingSection, setAddingSection] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [viewMode, setViewMode] = useState<'desktop' | 'tablet' | 'mobile'>('desktop')
  const nameInputRef = useRef<HTMLInputElement>(null)

  const sections = useMemo(() =>
    Array.isArray(project.sections) ? [...project.sections].sort((a, b) => a.order - b.order) : []
  , [project.sections])

  const selectedSection = useMemo(() =>
    sections.find(s => s.id === selectedSectionId) ?? null
  , [sections, selectedSectionId])

  const sectionHistory = useMemo(() => {
    if (!selectedSectionId) return []
    const h = project.refinement_history?.[selectedSectionId]
    return Array.isArray(h) ? h : []
  }, [project.refinement_history, selectedSectionId])

  const updateProjectField = useCallback((updates: Partial<Project>) => {
    const updated = { ...project, ...updates, updated_at: new Date().toISOString() }
    onUpdateProject(updated)
  }, [project, onUpdateProject])

  const handleNameSave = useCallback(() => {
    setEditingName(false)
    if (projectName.trim() && projectName !== project.name) {
      updateProjectField({ name: projectName.trim() })
    } else {
      setProjectName(project.name)
    }
  }, [projectName, project.name, updateProjectField])

  const moveSection = useCallback((sectionId: string, direction: 'up' | 'down') => {
    const sorted = [...sections]
    const idx = sorted.findIndex(s => s.id === sectionId)
    if (idx < 0) return
    if (direction === 'up' && idx === 0) return
    if (direction === 'down' && idx === sorted.length - 1) return
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1
    const tempOrder = sorted[idx].order
    sorted[idx] = { ...sorted[idx], order: sorted[swapIdx].order }
    sorted[swapIdx] = { ...sorted[swapIdx], order: tempOrder }
    updateProjectField({ sections: sorted })
  }, [sections, updateProjectField])

  const duplicateSection = useCallback((sectionId: string) => {
    const section = sections.find(s => s.id === sectionId)
    if (!section) return
    const newSection: DesignSection = {
      ...section,
      id: `${section.id}_copy_${generateId()}`,
      order: section.order + 0.5,
      title: `${section.title} (Copy)`
    }
    const updated = [...sections, newSection].sort((a, b) => a.order - b.order).map((s, i) => ({ ...s, order: i }))
    updateProjectField({ sections: updated })
    setSelectedSectionId(newSection.id)
  }, [sections, updateProjectField])

  const deleteSection = useCallback((sectionId: string) => {
    const updated = sections.filter(s => s.id !== sectionId).map((s, i) => ({ ...s, order: i }))
    updateProjectField({ sections: updated })
    if (selectedSectionId === sectionId) {
      setSelectedSectionId(updated.length > 0 ? updated[0]?.id ?? null : null)
    }
  }, [sections, selectedSectionId, updateProjectField])

  const handleRefineSection = async () => {
    if (!selectedSection || !refinementPrompt.trim()) return
    setRefining(true)
    setRefineError('')
    setChangeSummary('')
    setActiveAgentId(SECTION_REFINER_AGENT_ID)

    const pageContext = project.page_meta ? `Page type: ${project.page_meta.page_type}, Tone: ${project.page_meta.tone}` : ''
    const message = `Current section specification:
${JSON.stringify(selectedSection, null, 2)}

Refinement request: ${refinementPrompt}

${pageContext ? `Overall page context: ${pageContext}` : ''}`

    try {
      const result = await callAIAgent(message, SECTION_REFINER_AGENT_ID)
      if (result.success) {
        const parsed = parseLLMJson(result?.response?.result)
        if (parsed && parsed.updated_section) {
          const updated: DesignSection = {
            id: parsed.updated_section.id || selectedSection.id,
            type: parsed.updated_section.type || selectedSection.type,
            order: parsed.updated_section.order ?? selectedSection.order,
            title: parsed.updated_section.title || selectedSection.title,
            subtitle: parsed.updated_section.subtitle || '',
            layout: parsed.updated_section.layout || selectedSection.layout,
            visual_notes: parsed.updated_section.visual_notes || '',
            components: Array.isArray(parsed.updated_section.components)
              ? parsed.updated_section.components.map((c: any) => ({
                  type: c?.type || '',
                  content: c?.content || '',
                  style_hint: c?.style_hint || ''
                }))
              : selectedSection.components
          }

          const historyEntry: RefinementEntry = {
            prompt: refinementPrompt,
            timestamp: new Date().toISOString(),
            previous_section: { ...selectedSection }
          }

          const newHistory = { ...project.refinement_history }
          const sectionHistoryArr = Array.isArray(newHistory[selectedSection.id]) ? [...newHistory[selectedSection.id]] : []
          sectionHistoryArr.push(historyEntry)
          newHistory[selectedSection.id] = sectionHistoryArr

          const newSections = sections.map(s => s.id === selectedSection.id ? updated : s)
          updateProjectField({ sections: newSections, refinement_history: newHistory })

          if (parsed.change_summary) {
            setChangeSummary(parsed.change_summary)
          }
          setRefinementPrompt('')
        } else {
          setRefineError('The agent response did not contain an updated section.')
        }
      } else {
        setRefineError(result?.error || 'Refinement failed. Please try again.')
      }
    } catch (err) {
      setRefineError('An unexpected error occurred during refinement.')
      console.error('Refinement failed:', err)
    } finally {
      setRefining(false)
      setActiveAgentId(null)
    }
  }

  const handleAddSection = async () => {
    if (!addSectionPrompt.trim()) return
    setAddingSection(true)
    setActiveAgentId(PAGE_DESIGN_AGENT_ID)

    const message = `Create a single new section for an existing page design.
Page type: ${project.page_type}
Tone: ${project.tone}
Request: ${addSectionPrompt}
The section should have an order of ${sections.length}.
Return it in the standard format with sections array containing just this one section and page_meta.`

    try {
      const result = await callAIAgent(message, PAGE_DESIGN_AGENT_ID)
      if (result.success) {
        const parsed = parseLLMJson(result?.response?.result)
        if (parsed) {
          let newSection: DesignSection | null = null
          if (parsed.sections && Array.isArray(parsed.sections) && parsed.sections.length > 0) {
            const s = parsed.sections[0]
            newSection = {
              id: s.id || `section_new_${generateId()}`,
              type: s.type || 'custom',
              order: sections.length,
              title: s.title || addSectionPrompt,
              subtitle: s.subtitle || '',
              layout: s.layout || 'default',
              visual_notes: s.visual_notes || '',
              components: Array.isArray(s.components) ? s.components.map((c: any) => ({
                type: c?.type || '',
                content: c?.content || '',
                style_hint: c?.style_hint || ''
              })) : []
            }
          } else if (parsed.updated_section) {
            const s = parsed.updated_section
            newSection = {
              id: s.id || `section_new_${generateId()}`,
              type: s.type || 'custom',
              order: sections.length,
              title: s.title || addSectionPrompt,
              subtitle: s.subtitle || '',
              layout: s.layout || 'default',
              visual_notes: s.visual_notes || '',
              components: Array.isArray(s.components) ? s.components.map((c: any) => ({
                type: c?.type || '',
                content: c?.content || '',
                style_hint: c?.style_hint || ''
              })) : []
            }
          }

          if (newSection) {
            updateProjectField({ sections: [...sections, newSection] })
            setSelectedSectionId(newSection.id)
            setAddSectionPrompt('')
            setAddingSectionOpen(false)
          }
        }
      }
    } catch (err) {
      console.error('Add section failed:', err)
    } finally {
      setAddingSection(false)
      setActiveAgentId(null)
    }
  }

  useEffect(() => {
    if (editingName && nameInputRef.current) {
      nameInputRef.current.focus()
      nameInputRef.current.select()
    }
  }, [editingName])

  const canvasMaxWidth = viewMode === 'desktop' ? 'max-w-full' : viewMode === 'tablet' ? 'max-w-2xl' : 'max-w-sm'

  return (
    <div className="h-screen flex flex-col bg-background overflow-hidden">
      {/* Top Bar */}
      <header className="border-b border-border bg-card flex-shrink-0">
        <div className="flex items-center justify-between px-6 py-3">
          <div className="flex items-center gap-4">
            <button
              onClick={onBack}
              className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors font-light tracking-wider"
            >
              <HiOutlineArrowLeft className="w-4 h-4" />
            </button>
            <Separator orientation="vertical" className="h-5" />
            {editingName ? (
              <Input
                ref={nameInputRef}
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                onBlur={handleNameSave}
                onKeyDown={(e) => { if (e.key === 'Enter') handleNameSave() }}
                className="rounded-none border-border font-serif font-medium text-base tracking-wider h-8 w-64"
              />
            ) : (
              <button
                onClick={() => setEditingName(true)}
                className="flex items-center gap-2 text-base font-serif font-medium tracking-wider hover:text-primary transition-colors"
              >
                {project.name}
                <HiOutlinePencil className="w-3 h-3 text-muted-foreground" />
              </button>
            )}
          </div>
          <div className="flex items-center gap-3">
            {/* View Mode Toggle */}
            <div className="flex border border-border">
              {(['desktop', 'tablet', 'mobile'] as const).map(mode => (
                <button
                  key={mode}
                  onClick={() => setViewMode(mode)}
                  className={`px-3 py-1.5 text-xs tracking-wider font-light capitalize transition-colors ${viewMode === mode ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}`}
                >
                  {mode}
                </button>
              ))}
            </div>
            <Separator orientation="vertical" className="h-5" />
            <span className="text-xs text-muted-foreground font-light tracking-wider">Auto-saved</span>
            <Separator orientation="vertical" className="h-5" />
            <Button
              onClick={onExport}
              variant="outline"
              size="sm"
              className="rounded-none tracking-wider text-xs font-light"
            >
              <HiOutlineDownload className="w-3.5 h-3.5 mr-1.5" />
              Export
            </Button>
          </div>
        </div>
      </header>

      {/* Three-Zone Layout */}
      <div className="flex flex-1 overflow-hidden">
        {/* LEFT: Section Navigator */}
        {sidebarOpen && (
          <div className="w-64 border-r border-border bg-card flex flex-col flex-shrink-0">
            <div className="flex items-center justify-between px-4 py-3 border-b border-border">
              <h3 className="text-xs tracking-wider uppercase text-muted-foreground font-light">Sections</h3>
              <button onClick={() => setSidebarOpen(false)} className="text-muted-foreground hover:text-foreground transition-colors">
                <HiOutlineChevronLeft className="w-4 h-4" />
              </button>
            </div>
            <ScrollArea className="flex-1">
              <div className="p-2 space-y-1">
                {sections.map((section, idx) => (
                  <div
                    key={section.id}
                    className={`group flex items-center gap-2 px-3 py-2.5 cursor-pointer transition-colors border ${selectedSectionId === section.id ? 'border-primary bg-primary/5' : 'border-transparent hover:bg-muted'}`}
                    onClick={() => setSelectedSectionId(section.id)}
                  >
                    <span className="text-muted-foreground flex-shrink-0">{getSectionIcon(section.type)}</span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-light truncate tracking-wider">{section.title || `Section ${idx + 1}`}</p>
                      <p className="text-xs text-muted-foreground font-light capitalize truncate">{section.type}</p>
                    </div>
                    <div className="hidden group-hover:flex items-center gap-0.5 flex-shrink-0">
                      <button
                        onClick={(e) => { e.stopPropagation(); moveSection(section.id, 'up') }}
                        className={`p-0.5 transition-colors ${idx === 0 ? 'text-muted-foreground/30' : 'text-muted-foreground hover:text-foreground'}`}
                      >
                        <HiOutlineChevronUp className="w-3 h-3" />
                      </button>
                      <button
                        onClick={(e) => { e.stopPropagation(); moveSection(section.id, 'down') }}
                        className={`p-0.5 transition-colors ${idx === sections.length - 1 ? 'text-muted-foreground/30' : 'text-muted-foreground hover:text-foreground'}`}
                      >
                        <HiOutlineChevronDown className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </ScrollArea>
            {/* Add Section */}
            <div className="border-t border-border p-3">
              {addingSectionOpen ? (
                <div className="space-y-2">
                  <Textarea
                    value={addSectionPrompt}
                    onChange={(e) => setAddSectionPrompt(e.target.value)}
                    placeholder="Describe the new section..."
                    className="rounded-none border-border font-light text-xs min-h-[60px]"
                    rows={3}
                  />
                  <div className="flex gap-2">
                    <Button
                      onClick={handleAddSection}
                      disabled={addingSection || !addSectionPrompt.trim()}
                      size="sm"
                      className="rounded-none text-xs tracking-wider font-light flex-1 bg-foreground text-background hover:bg-foreground/90"
                    >
                      {addingSection ? <HiOutlineRefresh className="w-3 h-3 animate-spin" /> : 'Add'}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="rounded-none text-xs"
                      onClick={() => { setAddingSectionOpen(false); setAddSectionPrompt('') }}
                    >
                      <HiOutlineX className="w-3 h-3" />
                    </Button>
                  </div>
                </div>
              ) : (
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full rounded-none text-xs tracking-wider font-light"
                  onClick={() => setAddingSectionOpen(true)}
                >
                  <HiOutlinePlus className="w-3 h-3 mr-1.5" />
                  Add Section
                </Button>
              )}
            </div>
          </div>
        )}

        {/* Show sidebar toggle when collapsed */}
        {!sidebarOpen && (
          <button
            onClick={() => setSidebarOpen(true)}
            className="w-8 border-r border-border bg-card flex items-center justify-center hover:bg-muted transition-colors flex-shrink-0"
          >
            <HiOutlineCollection className="w-4 h-4 text-muted-foreground" />
          </button>
        )}

        {/* CENTER: Canvas */}
        <div className="flex-1 overflow-y-auto bg-background">
          <div className={`mx-auto transition-all duration-300 ${canvasMaxWidth}`}>
            {/* Page Meta Header */}
            {project.page_meta && (
              <div className="border-b border-border px-8 py-6 bg-card">
                <div className="flex items-center gap-3 flex-wrap">
                  <Badge variant="secondary" className="rounded-none text-xs tracking-wider font-light">{project.page_meta.page_type}</Badge>
                  <Badge variant="outline" className="rounded-none text-xs tracking-wider font-light capitalize">{project.page_meta.tone}</Badge>
                </div>
                {project.page_meta.color_direction && (
                  <p className="text-xs text-muted-foreground font-light mt-2 leading-relaxed">{project.page_meta.color_direction}</p>
                )}
                {project.page_meta.typography_notes && (
                  <p className="text-xs text-muted-foreground font-light mt-1 leading-relaxed">{project.page_meta.typography_notes}</p>
                )}
              </div>
            )}

            {/* Sections */}
            <div className="p-8 space-y-6">
              {sections.length === 0 && (
                <div className="flex flex-col items-center justify-center py-24">
                  <HiOutlineTemplate className="w-12 h-12 text-muted-foreground mb-4" />
                  <p className="text-sm text-muted-foreground font-light tracking-wider">No sections generated yet.</p>
                </div>
              )}
              {sections.map((section, idx) => (
                <Card
                  key={section.id}
                  className={`rounded-none border cursor-pointer transition-all ${selectedSectionId === section.id ? 'border-primary shadow-sm' : 'border-border hover:border-muted-foreground/30'}`}
                  onClick={() => setSelectedSectionId(section.id)}
                >
                  <CardHeader className="pb-3">
                    <div className="flex items-start justify-between">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 border border-border flex items-center justify-center text-muted-foreground flex-shrink-0">
                          {getSectionIcon(section.type)}
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs text-muted-foreground font-light tracking-wider">{String(idx + 1).padStart(2, '0')}</span>
                            <CardTitle className="text-base font-serif font-medium tracking-wider">{section.title || 'Untitled Section'}</CardTitle>
                          </div>
                          {section.subtitle && (
                            <CardDescription className="text-sm font-light mt-0.5 leading-relaxed">{section.subtitle}</CardDescription>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 flex-shrink-0">
                        <Badge variant="outline" className="rounded-none text-xs tracking-wider font-light capitalize">{section.type}</Badge>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="rounded-none h-7 w-7 p-0"
                          onClick={(e) => { e.stopPropagation(); duplicateSection(section.id) }}
                        >
                          <HiOutlineDuplicate className="w-3.5 h-3.5 text-muted-foreground" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="rounded-none h-7 w-7 p-0"
                          onClick={(e) => { e.stopPropagation(); deleteSection(section.id) }}
                        >
                          <HiOutlineTrash className="w-3.5 h-3.5 text-muted-foreground" />
                        </Button>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="pt-0">
                    {/* Layout Badge */}
                    <div className="flex items-center gap-2 mb-3">
                      <span className="text-xs text-muted-foreground font-light tracking-wider uppercase">Layout:</span>
                      <Badge variant="secondary" className="rounded-none text-xs font-light">{section.layout}</Badge>
                    </div>

                    {/* Components */}
                    {Array.isArray(section.components) && section.components.length > 0 && (
                      <div className="space-y-2 mb-4">
                        <span className="text-xs text-muted-foreground font-light tracking-wider uppercase">Components</span>
                        <div className="space-y-1.5">
                          {section.components.map((comp, ci) => (
                            <div key={ci} className="flex items-start gap-3 p-3 bg-muted/50 border border-border/50">
                              <Badge variant="outline" className="rounded-none text-xs font-light flex-shrink-0 mt-0.5">{comp.type || 'element'}</Badge>
                              <div className="flex-1 min-w-0">
                                <p className="text-sm font-light leading-relaxed">{comp.content}</p>
                                {comp.style_hint && (
                                  <p className="text-xs text-muted-foreground font-light mt-1 italic">{comp.style_hint}</p>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Visual Notes */}
                    {section.visual_notes && (
                      <div className="border-t border-border/50 pt-3">
                        <span className="text-xs text-muted-foreground font-light tracking-wider uppercase">Visual Direction</span>
                        <p className="text-sm font-light leading-relaxed text-muted-foreground mt-1">{section.visual_notes}</p>
                      </div>
                    )}
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        </div>

        {/* RIGHT: Refinement Panel */}
        {refinePanelOpen && (
          <div className="w-80 border-l border-border bg-card flex flex-col flex-shrink-0">
            <div className="flex items-center justify-between px-4 py-3 border-b border-border">
              <h3 className="text-xs tracking-wider uppercase text-muted-foreground font-light">Refine</h3>
              <button onClick={() => setRefinePanelOpen(false)} className="text-muted-foreground hover:text-foreground transition-colors">
                <HiOutlineX className="w-4 h-4" />
              </button>
            </div>
            <ScrollArea className="flex-1">
              <div className="p-4">
                {selectedSection ? (
                  <div className="space-y-6">
                    {/* Selected Section Info */}
                    <div className="space-y-2">
                      <div className="flex items-center gap-2">
                        {getSectionIcon(selectedSection.type)}
                        <h4 className="text-sm font-serif font-medium tracking-wider">{selectedSection.title || 'Untitled'}</h4>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        <Badge variant="outline" className="rounded-none text-xs font-light capitalize">{selectedSection.type}</Badge>
                        <Badge variant="secondary" className="rounded-none text-xs font-light">{selectedSection.layout}</Badge>
                      </div>
                    </div>

                    <Separator />

                    {/* Refinement Input */}
                    <div className="space-y-3">
                      <Label className="text-xs tracking-wider uppercase text-muted-foreground font-light">Refinement Prompt</Label>
                      <Textarea
                        value={refinementPrompt}
                        onChange={(e) => setRefinementPrompt(e.target.value)}
                        placeholder="e.g. Make the hero more impactful with a stronger call to action. Add a secondary subtitle."
                        className="rounded-none border-border font-light text-sm min-h-[100px] leading-relaxed"
                        rows={4}
                      />
                      <Button
                        onClick={handleRefineSection}
                        disabled={refining || !refinementPrompt.trim()}
                        className="w-full rounded-none tracking-wider text-xs font-light bg-foreground text-background hover:bg-foreground/90"
                      >
                        {refining ? (
                          <span className="flex items-center gap-2">
                            <HiOutlineRefresh className="w-3.5 h-3.5 animate-spin" />
                            Refining...
                          </span>
                        ) : (
                          <span className="flex items-center gap-2">
                            <HiOutlineRefresh className="w-3.5 h-3.5" />
                            Refine Section
                          </span>
                        )}
                      </Button>
                    </div>

                    {/* Refine Error */}
                    {refineError && (
                      <div className="border border-destructive/30 bg-destructive/5 p-3">
                        <p className="text-xs text-destructive font-light">{refineError}</p>
                      </div>
                    )}

                    {/* Change Summary */}
                    {changeSummary && (
                      <div className="border border-primary/30 bg-primary/5 p-3">
                        <span className="text-xs tracking-wider uppercase text-primary font-light">Changes Applied</span>
                        <p className="text-sm font-light leading-relaxed mt-1">{changeSummary}</p>
                      </div>
                    )}

                    <Separator />

                    {/* Refinement History */}
                    <Collapsible open={historyOpen} onOpenChange={setHistoryOpen}>
                      <CollapsibleTrigger className="flex items-center justify-between w-full text-xs tracking-wider uppercase text-muted-foreground font-light hover:text-foreground transition-colors">
                        <span>History ({sectionHistory.length})</span>
                        {historyOpen ? <HiOutlineChevronUp className="w-3 h-3" /> : <HiOutlineChevronDown className="w-3 h-3" />}
                      </CollapsibleTrigger>
                      <CollapsibleContent className="pt-3 space-y-2">
                        {sectionHistory.length === 0 ? (
                          <p className="text-xs text-muted-foreground font-light">No refinements yet.</p>
                        ) : (
                          sectionHistory.map((entry, i) => (
                            <div key={i} className="border border-border p-2.5">
                              <p className="text-xs font-light leading-relaxed">{entry.prompt}</p>
                              <p className="text-xs text-muted-foreground font-light mt-1">
                                {(() => {
                                  try {
                                    return new Date(entry.timestamp).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
                                  } catch {
                                    return ''
                                  }
                                })()}
                              </p>
                            </div>
                          ))
                        )}
                      </CollapsibleContent>
                    </Collapsible>

                    <Separator />

                    {/* Section Details */}
                    <div className="space-y-3">
                      <span className="text-xs tracking-wider uppercase text-muted-foreground font-light">Section Details</span>
                      <div className="space-y-2">
                        <div>
                          <span className="text-xs text-muted-foreground font-light">ID</span>
                          <p className="text-xs font-light font-mono break-all">{selectedSection.id}</p>
                        </div>
                        <div>
                          <span className="text-xs text-muted-foreground font-light">Order</span>
                          <p className="text-xs font-light">{selectedSection.order}</p>
                        </div>
                        <div>
                          <span className="text-xs text-muted-foreground font-light">Components</span>
                          <p className="text-xs font-light">{Array.isArray(selectedSection.components) ? selectedSection.components.length : 0} items</p>
                        </div>
                        {selectedSection.visual_notes && (
                          <div>
                            <span className="text-xs text-muted-foreground font-light">Visual Notes</span>
                            <p className="text-xs font-light leading-relaxed">{selectedSection.visual_notes}</p>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center py-16 text-center">
                    <HiOutlineEye className="w-8 h-8 text-muted-foreground mb-3" />
                    <p className="text-sm text-muted-foreground font-light tracking-wider">Select a section to refine</p>
                  </div>
                )}
              </div>
            </ScrollArea>
          </div>
        )}

        {/* Show refine panel toggle when collapsed */}
        {!refinePanelOpen && (
          <button
            onClick={() => setRefinePanelOpen(true)}
            className="w-8 border-l border-border bg-card flex items-center justify-center hover:bg-muted transition-colors flex-shrink-0"
          >
            <HiOutlinePencil className="w-4 h-4 text-muted-foreground" />
          </button>
        )}
      </div>

      {/* Agent Status */}
      <AgentStatusBar activeAgentId={activeAgentId} />
    </div>
  )
}

// ─── EXPORT MODAL ───────────────────────────────────────────────────────────────
function ExportModal({
  project,
  open,
  onClose
}: {
  project: Project | null
  open: boolean
  onClose: () => void
}) {
  const [format, setFormat] = useState<'json' | 'markdown'>('json')
  const [copied, setCopied] = useState(false)

  if (!project) return null

  const getContent = () => {
    if (format === 'json') {
      const spec = {
        project_name: project.name,
        page_type: project.page_type,
        page_meta: project.page_meta,
        sections: Array.isArray(project.sections) ? project.sections : []
      }
      return JSON.stringify(spec, null, 2)
    } else {
      let md = `# ${project.name}\n\n`
      md += `**Page Type:** ${project.page_type}\n`
      md += `**Tone:** ${project.page_meta?.tone || 'N/A'}\n`
      if (project.page_meta?.color_direction) {
        md += `**Color Direction:** ${project.page_meta.color_direction}\n`
      }
      if (project.page_meta?.typography_notes) {
        md += `**Typography:** ${project.page_meta.typography_notes}\n`
      }
      md += '\n'
      const secs = Array.isArray(project.sections) ? project.sections : []
      secs.forEach((s, i) => {
        md += `## ${i + 1}. ${s.title} (${s.type})\n\n`
        md += `**Layout:** ${s.layout}\n`
        if (s.subtitle) md += `${s.subtitle}\n`
        md += '\n'
        if (Array.isArray(s.components)) {
          s.components.forEach(c => {
            md += `- **${c.type}**: ${c.content}\n`
            if (c.style_hint) md += `  _Style: ${c.style_hint}_\n`
          })
        }
        if (s.visual_notes) {
          md += `\n*Visual Notes:* ${s.visual_notes}\n`
        }
        md += '\n---\n\n'
      })
      return md
    }
  }

  const handleDownload = () => {
    const content = getContent()
    const ext = format === 'json' ? 'json' : 'md'
    const mimeType = format === 'json' ? 'application/json' : 'text/markdown'
    const blob = new Blob([content], { type: mimeType })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${project.name.replace(/\s+/g, '_')}_design_spec.${ext}`
    a.click()
    URL.revokeObjectURL(url)
  }

  const handleCopy = async () => {
    const content = getContent()
    const ok = await copyToClipboard(content)
    if (ok) {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="rounded-none max-w-4xl max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="font-serif font-medium tracking-wider">Export Specification</DialogTitle>
          <DialogDescription className="font-light text-sm">Download or copy your complete design specification.</DialogDescription>
        </DialogHeader>

        {/* Format Toggle */}
        <div className="flex items-center gap-2 py-2">
          <Tabs value={format} onValueChange={(v) => setFormat(v as 'json' | 'markdown')}>
            <TabsList className="rounded-none bg-muted">
              <TabsTrigger value="json" className="rounded-none text-xs tracking-wider font-light">
                <HiOutlineCode className="w-3.5 h-3.5 mr-1.5" />
                JSON
              </TabsTrigger>
              <TabsTrigger value="markdown" className="rounded-none text-xs tracking-wider font-light">
                <HiOutlineDocument className="w-3.5 h-3.5 mr-1.5" />
                Markdown
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </div>

        {/* Preview */}
        <ScrollArea className="flex-1 min-h-0 border border-border bg-muted/30">
          <pre className="p-6 text-xs font-mono leading-relaxed whitespace-pre-wrap break-words">{getContent()}</pre>
        </ScrollArea>

        <DialogFooter className="gap-2 pt-4">
          <Button variant="outline" className="rounded-none tracking-wider text-xs font-light" onClick={handleCopy}>
            <HiOutlineClipboard className="w-3.5 h-3.5 mr-1.5" />
            {copied ? 'Copied' : 'Copy'}
          </Button>
          <Button className="rounded-none tracking-wider text-xs font-light bg-foreground text-background hover:bg-foreground/90" onClick={handleDownload}>
            <HiOutlineDownload className="w-3.5 h-3.5 mr-1.5" />
            Download .{format === 'json' ? 'json' : 'md'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ─── MAIN PAGE ──────────────────────────────────────────────────────────────────
export default function Page() {
  const [view, setView] = useState<ViewType>('dashboard')
  const [projects, setProjects] = useState<Project[]>([])
  const [currentProjectId, setCurrentProjectId] = useState<string | null>(null)
  const [sampleData, setSampleData] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [activeAgentId, setActiveAgentId] = useState<string | null>(null)
  const [initialized, setInitialized] = useState(false)

  // Load projects on mount
  useEffect(() => {
    const loaded = loadProjects()
    setProjects(loaded)
    setInitialized(true)
  }, [])

  // Auto-save whenever projects change (after initial load)
  useEffect(() => {
    if (initialized) {
      saveProjects(projects)
    }
  }, [projects, initialized])

  // Sample data toggle
  const handleToggleSample = useCallback((enabled: boolean) => {
    setSampleData(enabled)
    if (enabled) {
      const existingIds = new Set(projects.map(p => p.id))
      const samples: Project[] = []
      if (!existingIds.has('sample_1')) samples.push(createSampleProject())
      if (!existingIds.has('sample_2')) samples.push(createSampleProject2())
      if (samples.length > 0) {
        setProjects(prev => [...samples, ...prev])
      }
    } else {
      setProjects(prev => prev.filter(p => p.id !== 'sample_1' && p.id !== 'sample_2'))
    }
  }, [projects])

  const currentProject = useMemo(() =>
    projects.find(p => p.id === currentProjectId) ?? null
  , [projects, currentProjectId])

  const handleNewProject = useCallback(() => {
    setView('create')
  }, [])

  const handleOpenProject = useCallback((id: string) => {
    setCurrentProjectId(id)
    setView('editor')
  }, [])

  const handleDeleteProject = useCallback((id: string) => {
    setProjects(prev => prev.filter(p => p.id !== id))
    if (currentProjectId === id) {
      setCurrentProjectId(null)
      setView('dashboard')
    }
  }, [currentProjectId])

  const handleProjectCreated = useCallback((project: Project) => {
    setProjects(prev => [project, ...prev])
    setCurrentProjectId(project.id)
    setView('editor')
  }, [])

  const handleUpdateProject = useCallback((updated: Project) => {
    setProjects(prev => prev.map(p => p.id === updated.id ? updated : p))
  }, [])

  const handleBackToDashboard = useCallback(() => {
    setCurrentProjectId(null)
    setView('dashboard')
  }, [])

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-background text-foreground">
        {view === 'dashboard' && (
          <DashboardView
            projects={projects}
            onNewProject={handleNewProject}
            onOpenProject={handleOpenProject}
            onDeleteProject={handleDeleteProject}
            sampleData={sampleData}
            onToggleSample={handleToggleSample}
          />
        )}

        {view === 'create' && (
          <CreateView
            onBack={handleBackToDashboard}
            onProjectCreated={handleProjectCreated}
            setActiveAgentId={setActiveAgentId}
          />
        )}

        {view === 'editor' && currentProject && (
          <EditorView
            project={currentProject}
            onUpdateProject={handleUpdateProject}
            onBack={handleBackToDashboard}
            onExport={() => setExportOpen(true)}
            setActiveAgentId={setActiveAgentId}
            activeAgentId={activeAgentId}
          />
        )}

        {/* Export Modal */}
        <ExportModal
          project={currentProject}
          open={exportOpen}
          onClose={() => setExportOpen(false)}
        />
      </div>
    </ErrorBoundary>
  )
}
